import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const sqlFile = name => readFile(new URL(`../supabase/${name}`, import.meta.url), "utf8");

const ids = {
  admin: "00000000-0000-4000-8000-000000000001", driverA: "00000000-0000-4000-8000-000000000002",
  otherAdmin: "00000000-0000-4000-8000-000000000003", company: "00000000-0000-4000-8000-0000000000c1",
  other: "00000000-0000-4000-8000-0000000000c2", crewA: "00000000-0000-4000-8000-0000000000a1",
  load: "10000000-0000-4000-8000-000000000001"
};

async function setup() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    grant usage on schema auth to authenticated, service_role;
    create table auth.users (id uuid primary key, email text);
    grant select on auth.users to service_role;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant execute on function auth.uid() to authenticated;
    grant usage on schema public to authenticated, service_role;
    create table public.bbb_owners (user_id uuid primary key references auth.users(id));
    alter table public.bbb_owners enable row level security;
    grant select on public.bbb_owners to authenticated;
    create policy own on public.bbb_owners for select to authenticated using (user_id = auth.uid());
  `);
  for (const file of ["bbb_load_companies.sql", "bbb_load_workflow.sql", "bbb_load_pid_forms.sql",
    "bbb_load_subscriptions.sql", "bbb_load_history_archive.sql", "bbb_load_edit_loads.sql", "bbb_load_edit_loads.sql"]) {
    await db.exec(await sqlFile(file));
  }
  return db;
}

async function as(db, user, fn) {
  await db.exec("begin");
  try {
    await db.query("select set_config('request.jwt.claim.sub', $1, true)", [user]);
    await db.exec("set local role authenticated");
    const result = await fn();
    await db.exec("commit");
    return result;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

function edit(db, args) {
  const a = { load: ids.load, jobType: "haul", pid: "P100", material: "Gravel", cell: null, pickupTime: null,
    dropoffTime: null, weightIn: null, weightOut: null, pickupPid: null, dropoffPid: null, ...args };
  return db.query(`select public.bbb_load_admin_update_job($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
    [a.load, a.jobType, a.pid, a.material, a.cell, a.pickupTime, a.dropoffTime, a.weightIn, a.weightOut, a.pickupPid, a.dropoffPid]);
}

test("company admins can edit a submitted load; drivers and other companies can't", async () => {
  const db = await setup();
  try {
    await db.exec(`
      insert into auth.users (id) values ('${ids.admin}'), ('${ids.driverA}'), ('${ids.otherAdmin}');
      insert into public.bbb_load_companies (id, name) values ('${ids.company}', 'A'), ('${ids.other}', 'B');
      insert into public.bbb_load_crew (id, company_id, first_name, last_name, truck_number) values
        ('${ids.crewA}', '${ids.company}', 'Ann', 'Driver', '12');
      insert into public.bbb_load_members (user_id, company_id, role, crew_id) values
        ('${ids.admin}', '${ids.company}', 'admin', null), ('${ids.driverA}', '${ids.company}', 'driver', '${ids.crewA}'),
        ('${ids.otherAdmin}', '${ids.other}', 'admin', null);
      insert into public.bbb_load_pids (company_id, pid, job_settings) values
        ('${ids.company}', 'P100', '{"backfill": {"allowed": true, "fields": ["weight_in", "weight_out"]},
          "excavation": {"allowed": true, "fields": []}, "haul": {"allowed": true, "fields": ["pickup_time"]}}'),
        ('${ids.company}', 'P200', default), ('${ids.other}', 'X1', default);
    `);
    await as(db, ids.driverA, () => db.query(`select public.bbb_load_submit_job($1, $2, $3, '2026-12-01', 'haul', 'P100', 'Fill',
      null, '07:30', null, null, null, null, null)`, [ids.load, ids.company, ids.crewA]));

    // Admin corrects the load: different job type, PID, weights and locations.
    await as(db, ids.admin, () => edit(db, { jobType: "backfill", pid: "P200", weightIn: 60000, weightOut: 20000,
      pickupPid: "P100", dropoffPid: "P200", cell: " 4 " }));
    const row = (await db.query(`select job_type, pid, material, cell, pickup_time, weight_moved_lbs, pickup_destination,
      dropoff_destination, load_number, load_date::text, crew_id, edited_by from public.bbb_load_records where id = $1`, [ids.load])).rows[0];
    assert.deepEqual(row, { job_type: "backfill", pid: "P200", material: "Gravel", cell: "4", pickup_time: null,
      weight_moved_lbs: 40000, pickup_destination: "P100", dropoff_destination: "P200", load_number: 1,
      load_date: "2026-12-01", crew_id: ids.crewA, edited_by: ids.admin }, "edited fields saved; driver, date and number kept");

    // Inactive PIDs can still be chosen when fixing an old load.
    await db.exec("update public.bbb_load_pids set active = false where pid = 'P100'");
    await as(db, ids.admin, () => edit(db, { pid: "P100", pickupTime: "08:00", dropoffTime: "09:15" }));

    const rejects = (user, args, pattern, message) => assert.rejects(() => as(db, user, () => edit(db, args)), pattern, message);
    await rejects(ids.driverA, {}, /Only a company admin/, "drivers can't edit loads");
    await rejects(ids.otherAdmin, {}, /Only a company admin/, "another company's admin can't edit");
    await rejects(ids.admin, { pid: "X1" }, /PID from the company list/, "PID from another company");
    await rejects(ids.admin, { dropoffPid: "NOPE" }, /drop-off location/, "unknown location");
    await rejects(ids.admin, { weightIn: 10000, weightOut: 12000 }, /cannot be more than Weight-In/, "Weight-Out above Weight-In");
    await rejects(ids.admin, { weightIn: 300000 }, /valid load details/, "weight out of range");
    await rejects(ids.admin, { jobType: "dig" }, /valid load details/, "bad job type");
    await rejects(ids.admin, { material: " " }, /valid load details/, "material required");
    await assert.rejects(() => as(db, ids.admin, () => db.query(
      "update public.bbb_load_records set material = 'x' where id = $1", [ids.load])), /permission denied/, "no direct table updates");

    // Unpaid subscribers are locked out of edits like they are from logging.
    await db.exec(`insert into public.bbb_load_subscriptions (company_id, tier, square_status, payment_ok)
      values ('${ids.company}', 't15', 'CANCELED', false)`);
    await rejects(ids.admin, {}, /subscription is not active/, "unpaid company can't edit");
  } finally {
    await db.close();
  }
});

test("haul time is a PID form option and only counts where it's on", async () => {
  const db = await setup();
  try {
    await db.exec(await sqlFile("bbb_load_haul_time_option.sql"));
    await db.exec(await sqlFile("bbb_load_haul_time_option.sql"));
    await db.exec(`
      insert into auth.users (id) values ('${ids.admin}'), ('${ids.driverA}');
      insert into public.bbb_load_companies (id, name) values ('${ids.company}', 'A');
      insert into public.bbb_load_crew (id, company_id, first_name, last_name, truck_number) values
        ('${ids.crewA}', '${ids.company}', 'Ann', 'Driver', '12');
      insert into public.bbb_load_members (user_id, company_id, role, crew_id) values
        ('${ids.admin}', '${ids.company}', 'admin', null), ('${ids.driverA}', '${ids.company}', 'driver', '${ids.crewA}');
      insert into public.bbb_load_pids (company_id, pid, job_settings) values
        ('${ids.company}', 'P1', '{"backfill": {"allowed": true, "fields": ["pickup_time", "dropoff_time", "haul_time"]},
          "excavation": {"allowed": true, "fields": []}, "haul": {"allowed": true, "fields": ["pickup_time", "dropoff_time"]}}');
    `);
    const log = (job, request) => as(db, ids.driverA, () => db.query(`select public.bbb_load_submit_job($1, $2, $3, '2026-12-01', $4, 'P1',
      'Fill', null, '07:00', '08:30', null, null, null, null)`, [request, ids.company, ids.crewA, job]));
    await log("backfill", "20000000-0000-4000-8000-000000000001");
    await log("haul", "20000000-0000-4000-8000-000000000002");
    const totals = async () => (await as(db, ids.admin, () => db.query(
      "select loads::int, timed_loads::int, haul_minutes::int from public.bbb_load_pid_totals($1)", [ids.company]))).rows[0];
    assert.deepEqual(await totals(), { loads: 2, timed_loads: 1, haul_minutes: 90 }, "only the Backfill load counts");
    await as(db, ids.admin, () => db.query(`update public.bbb_load_pids
      set job_settings = jsonb_set(job_settings, '{backfill,fields}', '["pickup_time", "dropoff_time"]') where pid = 'P1'`));
    assert.deepEqual(await totals(), { loads: 2, timed_loads: 0, haul_minutes: 0 }, "turned off: no haul time");
    await assert.rejects(() => as(db, ids.admin, () => db.query(`update public.bbb_load_pids
      set job_settings = jsonb_set(job_settings, '{haul,fields}', '["haul_time", "haul_time"]') where pid = 'P1'`)), /check constraint/);
  } finally {
    await db.close();
  }
});
