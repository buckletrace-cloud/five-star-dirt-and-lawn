import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const ids = Array.from({ length: 4 }, (_, i) => `10000000-0000-4000-8000-00000000000${i + 1}`);
const [admin, driver, laborer, stranger] = ids;
const loadId = n => `30000000-0000-4000-8000-00000000000${n}`;

test("driver form settings decide required load fields, weights are bounded and Amount Hauled is computed", async () => {
  const db = new PGlite();
  const as = async (role, sub) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [sub || ""]);
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub, iat: Math.floor(Date.now() / 1000) + 5 })]);
    await db.exec(`set role ${role}`);
  };
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;`);
    for (const file of ["ground_breakers_staff_materials_preparation.sql", "ground_breakers_properties_preparation.sql",
      "ground_breakers_loads_preparation.sql", "ground_breakers_login_preparation.sql",
      "ground_breakers_crew_preparation.sql", "ground_breakers_archive_items_preparation.sql",
      "ground_breakers_load_weights_preparation.sql"]) {
      await db.exec(await readFile(new URL(`../supabase/${file}`, import.meta.url), "utf8"));
    }
    for (const id of ids) await db.query("insert into auth.users values ($1)", [id]);
    await db.query(`insert into public.ground_breakers_staff_access (user_id,role,active,must_change_password) values
      ($1,'owner',true,false), ($2,'truck_driver',true,false), ($3,'laborer',true,false)`, [admin, driver, laborer]);
    await db.query("insert into public.ground_breakers_driver_assignments(user_id,driver_name,truck) values ($1,'Dee Driver','T-12'), ($2,'Lou Laborer','T-7')", [driver, laborer]);
    await db.exec("set role service_role");
    const material = (await db.query("select public.ground_breakers_save_material($1,'Clay','clay') as id", [admin])).rows[0].id;
    const property = (await db.query(`select public.ground_breakers_save_pid_property($1,null,'GB-1','Co','','','','','Haul','Active',
      'Owner','555','','1 Rd','') as id`, [admin])).rows[0].id;
    await db.exec("reset role");
    await db.query("update public.ground_breakers_staff_access set role = 'admin' where user_id = $1", [admin]);

    const submit = "select public.ground_breakers_submit_load($1,$2,$3,'2026-11-30','2026-11-30 07:00','2026-11-30 07:30',$4,$5) as id";
    const settings = "select material,pickup,dropoff,in_weight,exit_weight from public.ground_breakers_load_form_settings";

    // Defaults keep today's form: material and times on, weights off. Every staff member can read the settings; others cannot.
    await as("authenticated", driver);
    assert.deepEqual((await db.query(settings)).rows[0], { material: true, pickup: true, dropoff: true, in_weight: false, exit_weight: false });
    await as("authenticated", stranger);
    assert.equal((await db.query(settings)).rows.length, 0);
    await as("anon");
    await assert.rejects(() => db.query(settings));

    // Weights off: any weights sent are dropped.
    await as("authenticated", driver);
    await db.query(submit, [loadId(1), property, material, 10, 20]);
    await db.exec("reset role");
    assert.deepEqual((await db.query("select in_weight, exit_weight, amount_hauled from public.ground_breakers_loads where id = $1", [loadId(1)])).rows[0],
      { in_weight: null, exit_weight: null, amount_hauled: null });

    // Only managers (through the service) can change the settings.
    const save = "select public.ground_breakers_save_load_form_settings($1,$2,$3,$4,$5,$6)";
    await as("authenticated", admin);
    await assert.rejects(() => db.query(save, [admin, true, true, true, true, true]));
    await assert.rejects(() => db.query("update public.ground_breakers_load_form_settings set in_weight = true"));
    await as("service_role");
    await assert.rejects(() => db.query(save, [driver, true, true, true, true, true]), /Access denied/);
    await db.query(save, [admin, false, true, true, true, true]);

    // Weights on and required; material hidden.
    await as("authenticated", driver);
    await assert.rejects(() => db.query(submit, [loadId(2), property, null, 15000, null]), /Incomplete load/);
    await assert.rejects(() => db.query(submit, [loadId(2), property, null, 1000000, 500]), /out of range|check/i);
    await assert.rejects(() => db.query(submit, [loadId(2), property, null, -1, 500]), /out of range|check/i);
    await db.query(submit, [loadId(2), property, material, 15000, 41250]);
    await db.query(submit, [loadId(2), property, material, 15000, 41250]); // same retry is accepted
    await assert.rejects(() => db.query(submit, [loadId(2), property, material, 15000, 41000]), /already used/);
    await as("authenticated", laborer);
    await db.query(submit, [loadId(3), property, null, 42000, 16500]); // loaded in, empty out
    await db.exec("reset role");
    assert.deepEqual((await db.query("select material_id, material, in_weight, exit_weight, amount_hauled from public.ground_breakers_loads where id = $1", [loadId(2)])).rows[0],
      { material_id: null, material: null, in_weight: 15000, exit_weight: 41250, amount_hauled: 26250 });
    assert.equal((await db.query("select amount_hauled from public.ground_breakers_loads where id = $1", [loadId(3)])).rows[0].amount_hauled, 25500);

    // Managers' report carries the weights.
    await as("authenticated", admin);
    const report = (await db.query("select public.ground_breakers_report_loads(null) as r")).rows[0].r;
    assert.equal(report.length, 3);
    assert.deepEqual(report.map(row => row.amount_hauled), [null, 26250, 25500]);
    // Drivers still see only their own loads.
    await as("authenticated", driver);
    assert.equal((await db.query("select * from public.ground_breakers_loads")).rows.length, 2);
  } finally { await db.close(); }
});
