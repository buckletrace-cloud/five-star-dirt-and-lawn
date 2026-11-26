import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("crew profiles do not grant accounts and link only explicitly active drivers", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;`);
    for (const file of ["ground_breakers_staff_materials_preparation.sql", "ground_breakers_properties_preparation.sql",
      "ground_breakers_loads_preparation.sql", "ground_breakers_login_preparation.sql",
      "ground_breakers_crew_preparation.sql", "ground_breakers_driver_linking_preparation.sql"]) {
      await db.exec(await readFile(new URL(`../supabase/${file}`, import.meta.url), "utf8"));
    }
    const [admin, driver, outsider, assigned, owner] = Array.from({ length: 5 }, (_, i) => `10000000-0000-4000-8000-00000000000${i + 1}`);
    for (const id of [admin, driver, outsider, assigned, owner]) await db.query("insert into auth.users values ($1)", [id]);
    await db.query("insert into public.ground_breakers_staff_access (user_id,role,active,must_change_password) values ($1, 'admin', true, false), ($2, 'truck_driver', true, false), ($3, 'truck_driver', true, false), ($4, 'owner', true, false)", [admin, driver, assigned, owner]);
    await db.query("insert into public.ground_breakers_driver_assignments(user_id,driver_name,truck) values ($1,'Existing Driver','Existing Truck')", [assigned]);
    await db.query(`insert into public.ground_breakers_login_names
      (username,user_id,internal_email,pin_salt,pin_hash) values
      ('driver.one', $1, 'gb-20000000-0000-4000-8000-000000000001@ground-breakers.invalid',
        'AAAAAAAAAAAAAAAAAAAAAA','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'),
      ('driver.two', $2, 'gb-20000000-0000-4000-8000-000000000002@ground-breakers.invalid',
        'AAAAAAAAAAAAAAAAAAAAAA','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')`, [driver, assigned]);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [admin]);
    await db.exec("set role authenticated");
    assert.deepEqual((await db.query("select * from public.ground_breakers_available_drivers()")).rows,
      [{ user_id: driver, username: "driver.one", role: "truck_driver" }]);
    await db.exec("reset role");
    const save = "select public.ground_breakers_save_crew($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as id";
    const args = [admin, null, "Sample", "Driver", "Truck A", "", "", "", "Truck Driver", driver];
    await db.query("update public.ground_breakers_staff_access set must_change_password = true where user_id = $1", [admin]);
    await db.exec("set role service_role");
    await assert.rejects(() => db.query(save, args));
    await db.exec("reset role");
    await db.query("update public.ground_breakers_staff_access set must_change_password = false where user_id = $1", [admin]);
    await db.exec("set role service_role");
    const id = (await db.query(save, args)).rows[0].id;
    await assert.rejects(() => db.query(save, [outsider, null, "Other", "Driver", "Truck B", "", "", "", "Truck Driver", driver]));
    await assert.rejects(() => db.query(save, [admin, null, "Other", "Driver", "Truck B", "", "", "", "Truck Driver", outsider]));
    await assert.rejects(() => db.query(save, [admin, null, "Other", "Driver", "Truck B", "", "", "", "Truck Driver", assigned]));
    await assert.rejects(() => db.query(save, [admin, null, "Other", "Driver", "Truck B", "", "", "", "Truck Driver", driver]));
    await db.query(save, [admin, id, "Sample", "Driver", "Truck B", "", "", "", "Truck Driver", driver]);
    await db.exec("reset role");
    await db.exec("set role authenticated");
    assert.equal((await db.query("select * from public.ground_breakers_available_drivers()")).rows.length, 0);
    await db.exec("reset role");
    const assignment = (await db.query("select driver_name, truck, crew_id from public.ground_breakers_driver_assignments where user_id = $1", [driver])).rows[0];
    assert.deepEqual(assignment, { driver_name: "Sample Driver", truck: "Truck B", crew_id: id });
    assert.equal((await db.query("select truck from public.ground_breakers_driver_assignments where user_id = $1", [assigned])).rows[0].truck, "Existing Truck");
    const priorIat = Math.floor(Date.now() / 1000);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [driver]);
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: driver, iat: priorIat })]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select public.ground_breakers_staff_role() as role")).rows[0].role, "truck_driver");
    assert.equal((await db.query("select * from public.ground_breakers_crew")).rows.length, 0);
    await assert.rejects(() => db.query("select * from public.ground_breakers_available_drivers()"));
    await assert.rejects(() => db.query(save, args));
    await assert.rejects(() => db.query("update public.ground_breakers_driver_assignments set truck = 'Changed'"));
    await db.exec("reset role");
    await db.exec("set role service_role");
    await assert.rejects(() => db.query(save, [admin, id, "Sample", "Driver", "", "", "", "", "Operator", null]));
    await db.exec("reset role");
    await db.query("update public.ground_breakers_staff_access set active = false where user_id = $1", [driver]);
    await db.exec("set role service_role");
    await db.query(save, [admin, id, "Sample", "Driver", "", "", "", "", "Operator", null]);
    await db.exec("reset role");
    assert.equal((await db.query("select * from public.ground_breakers_driver_assignments where user_id = $1", [driver])).rows.length, 0);
    assert.equal((await db.query("select role from public.ground_breakers_staff_access where user_id = $1", [driver])).rows[0].role, "truck_driver");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [admin]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select * from public.ground_breakers_available_drivers()")).rows.length, 0);
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [driver]);
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: driver, iat: priorIat })]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select public.ground_breakers_staff_role() as role")).rows[0].role, null);
    await db.exec("reset role");
    await db.exec("set role service_role");
    await db.query("select public.ground_breakers_update_crew_login($1,$2,$3,$4,$5,$6)",
      [owner, id, driver, "driver.updated", "BBBBBBBBBBBBBBBBBBBBBB", "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB"]);
    await db.exec("reset role");
    await db.exec("set role authenticated");
    assert.equal((await db.query("select public.ground_breakers_staff_role() as role")).rows[0].role, null);
    await db.exec("reset role");
    const newIat = Math.ceil(Date.now() / 1000) + 2;
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [driver]);
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub: driver, iat: newIat })]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select public.ground_breakers_staff_role() as role")).rows[0].role, "operator");
  } finally { await db.close(); }
});
