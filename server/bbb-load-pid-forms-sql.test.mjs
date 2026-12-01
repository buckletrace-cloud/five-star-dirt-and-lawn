import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const sqlFile = name => readFile(new URL(`../supabase/${name}`, import.meta.url), "utf8");

async function setup() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    grant usage on schema auth to authenticated;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant execute on function auth.uid() to authenticated;
    grant usage on schema public to authenticated;
    create table public.bbb_owners (user_id uuid primary key references auth.users(id));
    alter table public.bbb_owners enable row level security;
    grant select on public.bbb_owners to authenticated;
    create policy own on public.bbb_owners for select to authenticated using (user_id = auth.uid());
  `);
  await db.exec(await sqlFile("bbb_load_companies.sql"));
  await db.exec(await sqlFile("bbb_load_workflow.sql"));
  return db;
}

const ids = {
  admin: "00000000-0000-4000-8000-000000000001", driverA: "00000000-0000-4000-8000-000000000002",
  driverB: "00000000-0000-4000-8000-000000000003", company: "00000000-0000-4000-8000-0000000000c1",
  other: "00000000-0000-4000-8000-0000000000c2", crewA: "00000000-0000-4000-8000-0000000000a1",
  crewB: "00000000-0000-4000-8000-0000000000a2"
};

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

let requestCounter = 0;
const newRequest = () => `10000000-0000-4000-8000-${String(++requestCounter).padStart(12, "0")}`;
function submit(db, args) {
  const a = { request: newRequest(), company: ids.company, crew: ids.crewA, date: "2026-12-01", material: "Fill",
    cell: null, pickupTime: null, dropoffTime: null, weightIn: null, weightOut: null, pickupPid: null, dropoffPid: null, ...args };
  return db.query(`select public.bbb_load_submit_job($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14) as n`,
    [a.request, a.company, a.crew, a.date, a.jobType, a.pid, a.material, a.cell, a.pickupTime, a.dropoffTime,
      a.weightIn, a.weightOut, a.pickupPid, a.dropoffPid]).then(r => r.rows[0].n);
}

test("PID forms migration: settings, job types, weights, locations and totals", async () => {
  const db = await setup();
  try {
    // An existing PID from before the upgrade, plus an old-style load.
    await db.exec(`
      insert into auth.users (id) values ('${ids.admin}'), ('${ids.driverA}'), ('${ids.driverB}');
      insert into public.bbb_load_companies (id, name) values ('${ids.company}', 'A'), ('${ids.other}', 'B');
      insert into public.bbb_load_crew (id, company_id, first_name, last_name, truck_number) values
        ('${ids.crewA}', '${ids.company}', 'Ann', 'Driver', '12'), ('${ids.crewB}', '${ids.company}', 'Bo', 'Driver', '14');
      insert into public.bbb_load_members (user_id, company_id, role, crew_id) values
        ('${ids.admin}', '${ids.company}', 'admin', null), ('${ids.driverA}', '${ids.company}', 'driver', '${ids.crewA}'),
        ('${ids.driverB}', '${ids.company}', 'driver', '${ids.crewB}');
      insert into public.bbb_load_pids (company_id, pid) values ('${ids.company}', 'OLD1');
    `);
    await as(db, ids.driverA, () => db.query(`select public.bbb_load_submit($1, $2, $3, '2026-11-01', 'OLD1', '08:00', '09:00', 'Gravel')`,
      [newRequest(), ids.company, ids.crewA]));

    const migration = await sqlFile("bbb_load_pid_forms.sql");
    await db.exec(migration);
    await db.exec(migration); // re-runnable

    const old = (await db.query("select job_settings from public.bbb_load_pids where pid = 'OLD1'")).rows[0].job_settings;
    assert.deepEqual(old.haul, { allowed: true, fields: ["pickup_time", "dropoff_time"] }, "existing PIDs keep today's form");

    // Admin adds PIDs with details and per-job-type settings.
    const haulSettings = JSON.stringify({
      backfill: { allowed: false, fields: [] },
      excavation: { allowed: true, fields: ["weight_in", "weight_out"] },
      haul: { allowed: true, fields: ["weight_in", "weight_out", "pickup_location", "dropoff_location", "pickup_time"] }
    });
    await as(db, ids.admin, async () => {
      await db.query(`insert into public.bbb_load_pids (company_id, pid, name, address, contact_person, contact_phone, job_settings)
        values ($1, 'P100', 'North Pit', '1 Quarry Rd', 'Sam', '555-0100', $2)`, [ids.company, haulSettings]);
      await db.query(`insert into public.bbb_load_pids (company_id, pid, name, address) values ($1, 'P200', 'Lot 7', '9 Main St')`, [ids.company]);
      await db.query(`update public.bbb_load_pids set contact_person = 'Pat', notes = 'Use the north gate. Code 4471.' where pid = 'P200'`);
    });
    await assert.rejects(() => as(db, ids.admin, () => db.query(
      `update public.bbb_load_pids set job_settings = '{"haul": {"allowed": true, "fields": []}}' where pid = 'P200'`)),
      /check constraint/, "incomplete settings rejected");
    await assert.rejects(() => as(db, ids.admin, () => db.query(
      `update public.bbb_load_pids set job_settings = jsonb_set(job_settings, '{haul,fields}', '["weight_in","bogus"]') where pid = 'P200'`)),
      /check constraint/, "unknown field rejected");
    await assert.rejects(() => as(db, ids.driverA, () => db.query(
      `update public.bbb_load_pids set name = 'x' where pid = 'P200' returning id`).then(r => {
        if (!r.rows.length) throw new Error("not updated");
      })), "drivers cannot edit PIDs");

    const notes = await as(db, ids.driverA, () => db.query("select notes from public.bbb_load_pids where pid = 'P200'"));
    assert.equal(notes.rows[0].notes, "Use the north gate. Code 4471.", "drivers can read PID notes");
    await assert.rejects(() => as(db, ids.admin, () => db.query(`update public.bbb_load_pids set notes = repeat('x', 2001) where pid = 'P200'`)),
      /check constraint/, "notes limited to 2,000 characters");
    await as(db, ids.admin, () => db.query("update public.bbb_load_pids set date_started = '2026-11-01', date_ended = '2026-12-15' where pid = 'P200'"));
    await assert.rejects(() => as(db, ids.admin, () => db.query("update public.bbb_load_pids set date_ended = '2026-10-01' where pid = 'P200'")),
      /check constraint/, "end date can't be before start date");

    // Driver A logs a haul with weights and locations.
    const base = { jobType: "haul", pid: "P100", weightIn: 65000, weightOut: 24500, pickupPid: "P100", dropoffPid: "P200", pickupTime: "07:30" };
    const firstRequest = newRequest();
    assert.equal(await as(db, ids.driverA, () => submit(db, { ...base, request: firstRequest })), 1);
    assert.equal(await as(db, ids.driverA, () => submit(db, { ...base, request: firstRequest })), 1, "retry returns same number");
    assert.equal(await as(db, ids.driverB, () => submit(db, { ...base, crew: ids.crewB, weightIn: 60000, weightOut: 20000 })), 1);
    assert.equal(await as(db, ids.driverA, () => submit(db, { jobType: "excavation", pid: "P100", weightIn: 50000, weightOut: 20000 })), 2);

    const row = (await db.query(`select pickup_destination, dropoff_destination, weight_moved_lbs, job_type, dropoff_time
      from public.bbb_load_records where id = $1`, [firstRequest])).rows[0];
    assert.equal(row.pickup_destination, "P100");
    assert.equal(row.dropoff_destination, "P200");
    assert.equal(row.weight_moved_lbs, 40500);
    assert.equal(row.job_type, "haul");
    assert.equal(row.dropoff_time, null);

    // Rules enforced on the server.
    const rejects = (args, pattern, message) => assert.rejects(() => as(db, ids.driverA, () => submit(db, args)), pattern, message);
    await rejects({ jobType: "backfill", pid: "P100" }, /does not allow/, "job type not allowed for PID");
    await rejects({ ...base, weightOut: null }, /form for this PID has changed/, "missing required weight");
    await rejects({ ...base, dropoffTime: "09:00" }, /form for this PID has changed/, "field not on form");
    await rejects({ ...base, dropoffPid: "NOPE" }, /drop-off location/, "unknown location");
    await rejects({ ...base, pid: "NOPE" }, /PID from the company list/, "unknown PID");
    await rejects({ ...base, weightIn: -1 }, /valid load details/, "negative weight");
    await rejects({ ...base, weightIn: 300000 }, /valid load details/, "weight over 200,000 lbs");
    await rejects({ ...base, weightIn: 10000, weightOut: 12000 }, /cannot be more than Weight-In/, "Weight-Out above Weight-In");
    await rejects({ ...base, crew: ids.crewB }, /cannot submit/, "driver can't log for another driver");
    await rejects({ jobType: "dig", pid: "P100" }, /valid load details/, "bad job type");

    // Inactive PIDs: no new loads (through either submit function), and not usable as a location.
    await as(db, ids.admin, () => db.query("update public.bbb_load_pids set active = false where pid = 'P200'"));
    await rejects({ ...base, dropoffPid: "P200" }, /drop-off location/, "inactive PID can't be a location");
    await as(db, ids.admin, () => db.query("update public.bbb_load_pids set active = false where pid = 'P100'"));
    await rejects(base, /PID is inactive/, "inactive PID can't take loads");
    await assert.rejects(() => as(db, ids.driverA, () => db.query(
      "select public.bbb_load_submit(gen_random_uuid(), $1, $2, '2026-12-02', 'P100', '08:00', '09:00', 'Fill')", [ids.company, ids.crewA])),
      /PID is inactive/, "older submit function also blocked");
    await as(db, ids.admin, () => db.query("update public.bbb_load_pids set active = true"));
    assert.equal((await db.query("select job_status from public.bbb_load_pids where pid = 'OLD1'")).rows[0].job_status, "not_set");
    await as(db, ids.admin, () => db.query("update public.bbb_load_pids set job_status = 'in_progress' where pid = 'P100'"));
    await assert.rejects(() => as(db, ids.admin, () => db.query("update public.bbb_load_pids set job_status = 'done' where pid = 'P100'")),
      /check constraint/, "only Not Set / In Progress / Finished");

    // Totals combine drivers per PID; drivers only see their own.
    // Haul time: drop-off minus pick-up, with overnight loads rolling to the next day.
    const haul = await db.query(`select public.bbb_load_haul_minutes('07:30', '08:45') as a, public.bbb_load_haul_minutes('23:30', '00:15') as b,
      public.bbb_load_haul_minutes('07:30', null) as c`);
    assert.deepEqual(haul.rows[0], { a: 75, b: 45, c: null });
    const timed = await as(db, ids.admin, () => db.query(
      "select pid, timed_loads::int, haul_minutes::int from public.bbb_load_pid_totals($1) where pid = 'OLD1'", [ids.company]));
    assert.deepEqual(timed.rows, [{ pid: "OLD1", timed_loads: 1, haul_minutes: 60 }], "old 08:00-09:00 load = 60 min");
    const totals = await as(db, ids.admin, () => db.query(
      "select pid, loads::int, drivers::int, weight_moved_lbs::int from public.bbb_load_pid_totals($1)", [ids.company]));
    assert.deepEqual(totals.rows, [
      { pid: "OLD1", loads: 1, drivers: 1, weight_moved_lbs: 0 },
      { pid: "P100", loads: 3, drivers: 2, weight_moved_lbs: 110500 }
    ]);
    const own = await as(db, ids.driverA, () => db.query(
      "select pid, weight_moved_lbs::int from public.bbb_load_pid_totals($1, '2026-12-01', '2026-12-01')", [ids.company]));
    assert.deepEqual(own.rows, [{ pid: "P100", weight_moved_lbs: 70500 }]);
  } finally {
    await db.close();
  }
});
