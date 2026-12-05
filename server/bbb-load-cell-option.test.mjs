import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const sqlFile = name => readFile(new URL(`../supabase/${name}`, import.meta.url), "utf8");
const u = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function as(db, role, user, fn) {
  await db.exec("begin");
  try {
    if (user) await db.query("select set_config('request.jwt.claim.sub', $1, true)", [user]);
    await db.exec(`set local role ${role}`);
    const result = await fn();
    await db.exec("commit");
    return result;
  } catch (error) { await db.exec("rollback"); throw error; }
}

test("Cell is a per-form option: required when on, empty when off; companies using cells keep it", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth; grant usage on schema auth to authenticated, service_role;
      create table auth.users (id uuid primary key, email text); grant select on auth.users to service_role;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant execute on function auth.uid() to authenticated;
      grant usage on schema public to authenticated, service_role;
      create table public.bbb_owners (user_id uuid primary key references auth.users(id));
      alter table public.bbb_owners enable row level security;
      grant select on public.bbb_owners to authenticated;
      create policy own on public.bbb_owners for select to authenticated using (user_id = auth.uid());`);
    for (const f of ["bbb_load_companies.sql", "bbb_load_workflow.sql", "bbb_load_pid_forms.sql", "bbb_load_haul_time_option.sql"]) await db.exec(await sqlFile(f));
    const admin = u(1), withCells = u(10), noCells = u(20), crew = u(11);
    await db.exec(`insert into auth.users (id) values ('${admin}');
      insert into public.bbb_load_companies (id, name) values ('${withCells}', 'Uses cells'), ('${noCells}', 'No cells');
      insert into public.bbb_load_members (user_id, company_id, role) values ('${admin}', '${withCells}', 'admin');
      insert into public.bbb_load_crew (id, company_id, first_name, last_name) values ('${crew}', '${withCells}', 'D', 'R');
      insert into public.bbb_load_cells (company_id, cell) values ('${withCells}', 'C1');
      insert into public.bbb_load_materials (company_id, name) values ('${withCells}', 'Dirt');
      insert into public.bbb_load_pids (company_id, pid) values ('${withCells}', 'J1'), ('${noCells}', 'K1');
      update public.bbb_load_pids set job_settings = jsonb_set(job_settings, '{excavation,allowed}', 'false') where pid = 'J1';`);
    await db.exec(await sqlFile("bbb_load_cell_option.sql"));
    await db.exec(await sqlFile("bbb_load_cell_option.sql")); // re-runnable; one-time change not repeated

    const settings = async pid => (await db.query("select job_settings j from public.bbb_load_pids where pid = $1", [pid])).rows[0].j;
    const j1 = await settings("J1");
    assert.deepEqual(j1.backfill.fields, ["pickup_time", "dropoff_time", "cell"]);
    assert.deepEqual(j1.excavation.fields, ["pickup_time", "dropoff_time"], "not-allowed job types untouched");
    assert.deepEqual((await settings("K1")).haul.fields, ["pickup_time", "dropoff_time"], "no cells saved → off");

    const submit = cell => as(db, "authenticated", admin, () => db.query(
      `select public.bbb_load_submit_job(gen_random_uuid(), $1, $2, '2026-12-05', 'haul', 'J1', 'Dirt', $3, '08:00', '09:00') as n`,
      [withCells, crew, cell]));
    await assert.rejects(() => submit(null), /form for this PID has changed/);
    await assert.rejects(() => submit("C9"), /Choose a cell from the company list/);
    assert.equal((await submit("C1")).rows[0].n, 1);

    // Turned off: a cell isn't accepted any more.
    await db.exec(`update public.bbb_load_pids set job_settings = jsonb_set(job_settings, '{haul,fields}', '["pickup_time","dropoff_time"]') where pid = 'J1'`);
    await assert.rejects(() => submit("C1"), /form for this PID has changed/);
    assert.equal((await submit(null)).rows[0].n, 2);
    // Unknown field names are still rejected.
    await assert.rejects(() => db.exec(`update public.bbb_load_pids set job_settings = jsonb_set(job_settings, '{haul,fields}', '["bogus"]') where pid = 'J1'`));
  } finally { await db.close(); }
});
