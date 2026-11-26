import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("loads use authenticated driver assignment and atomically check active destinations and material", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;`);
    for (const file of ["ground_breakers_staff_materials_preparation.sql", "ground_breakers_properties_preparation.sql", "ground_breakers_loads_preparation.sql"]) {
      await db.exec(await readFile(new URL(`../supabase/${file}`, import.meta.url), "utf8"));
    }
    const [driver, other, foreman, stranger] = Array.from({ length: 4 }, (_, i) => `10000000-0000-4000-8000-00000000000${i + 1}`);
    for (const id of [driver, other, foreman, stranger]) await db.query("insert into auth.users values ($1)", [id]);
    await db.query("insert into public.ground_breakers_staff_access (user_id,role,active,must_change_password) values ($1, 'truck_driver', true, false), ($2, 'truck_driver', true, false), ($3, 'foreman', true, false)", [driver, other, foreman]);
    await db.query("insert into public.ground_breakers_driver_assignments values ($1, 'Sample Driver', 'Truck A')", [driver]);
    const pid = (await db.query("insert into public.ground_breakers_pids(pid) values ('PID') returning id")).rows[0].id;
    const prop = (await db.query("insert into public.ground_breakers_properties(pid_id, category, status, owner, phone, address) values ($1,'Haul','Active','Sample','000','Sample') returning id", [pid])).rows[0].id;
    const material = (await db.query("insert into public.ground_breakers_materials(name, name_key) values ('Sand', 'sand') returning id")).rows[0].id;
    const id = "20000000-0000-4000-8000-000000000001";
    const call = "select public.ground_breakers_submit_load($1,$2,$3,$4::date,$5::timestamp,$6::timestamp) as id";
    const args = [id, prop, material, "2026-01-02", "2026-01-02 08:00", "2026-01-02 09:00"];
    await db.query("update public.ground_breakers_staff_access set must_change_password = true where user_id = $1", [driver]);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [driver]);
    await db.exec("set role authenticated");
    await assert.rejects(() => db.query(call, args));
    assert.equal((await db.query("select public.ground_breakers_staff_role() as role")).rows[0].role, null);
    await db.exec("reset role");
    await db.query("update public.ground_breakers_staff_access set must_change_password = false where user_id = $1", [driver]);
    await db.exec("set role authenticated");
    assert.equal((await db.query(call, args)).rows[0].id, id);
    assert.equal((await db.query(call, args)).rows[0].id, id);
    await assert.rejects(() => db.query("select public.ground_breakers_report_loads(null::date)"));
    assert.equal((await db.query("select * from public.ground_breakers_today_loads('UTC')")).rows.length, 1);
    await assert.rejects(() => db.query("select * from public.ground_breakers_today_loads('not-a-timezone')"));
    await assert.rejects(() => db.query(call, [id, prop, material, "2026-01-03", args[4], args[5]]));
    await assert.rejects(() => db.query("insert into public.ground_breakers_loads(id) values ($1)", [id]));
    const stored = (await db.query("select driver_name, truck, pid, material from public.ground_breakers_loads")).rows[0];
    assert.deepEqual(stored, { driver_name: "Sample Driver", truck: "Truck A", pid: "PID", material: "Sand" });
    await db.exec("reset role");
    await db.query(`update public.ground_breakers_loads set submitted_at =
      (date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York') - interval '1 second' where id = $1`, [id]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select * from public.ground_breakers_today_loads('America/New_York')")).rows.length, 0);
    await db.exec("reset role");
    await db.query(`update public.ground_breakers_loads set submitted_at =
      (date_trunc('day', now() at time zone 'America/New_York') at time zone 'America/New_York') + interval '1 second' where id = $1`, [id]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select * from public.ground_breakers_today_loads('America/New_York')")).rows.length, 1);
    await db.exec("reset role");
    await db.query("update public.ground_breakers_properties set status = 'Inactive' where id = $1", [prop]);
    await db.exec("set role authenticated");
    await assert.rejects(() => db.query(call, ["20000000-0000-4000-8000-000000000002", ...args.slice(1)]));
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [other]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select * from public.ground_breakers_loads")).rows.length, 0);
    assert.equal((await db.query("select * from public.ground_breakers_today_loads('UTC')")).rows.length, 0);
    await assert.rejects(() => db.query(call, ["20000000-0000-4000-8000-000000000002", ...args.slice(1)]));
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [foreman]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select * from public.ground_breakers_loads")).rows.length, 1);
    assert.equal((await db.query("select jsonb_array_length(public.ground_breakers_report_loads('2026-01-02'::date)) as n")).rows[0].n, 1);
    assert.equal((await db.query("select jsonb_array_length(public.ground_breakers_report_loads('2026-01-03'::date)) as n")).rows[0].n, 0);
    await assert.rejects(() => db.query("select * from public.ground_breakers_today_loads('UTC')"));
    await assert.rejects(() => db.query(call, ["20000000-0000-4000-8000-000000000002", ...args.slice(1)]));
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [stranger]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select * from public.ground_breakers_loads")).rows.length, 0);
    await assert.rejects(() => db.query(call, ["20000000-0000-4000-8000-000000000002", ...args.slice(1)]));
    await db.exec("reset role");
    await db.query("update public.ground_breakers_staff_access set active = false where user_id = $1", [driver]);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [driver]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select * from public.ground_breakers_loads")).rows.length, 0);
    await assert.rejects(() => db.query(call, args));
    await db.exec("reset role");
    await db.query(`insert into public.ground_breakers_loads
      select gen_random_uuid(), l.driver_id, l.driver_name, l.truck, l.property_id, l.pid, l.material_id,
        l.material, l.load_date, l.pickup_local, l.dropoff_local, l.submitted_at
      from public.ground_breakers_loads l cross join generate_series(1,9999) where l.id = $1`, [id]);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [foreman]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select jsonb_array_length(public.ground_breakers_report_loads(null::date)) as n")).rows[0].n, 10000);
    await db.exec("reset role");
    await db.query(`insert into public.ground_breakers_loads
      select gen_random_uuid(), driver_id, driver_name, truck, property_id, pid, material_id,
        material, load_date, pickup_local, dropoff_local, submitted_at from public.ground_breakers_loads where id = $1`, [id]);
    await db.exec("set role authenticated");
    await assert.rejects(() => db.query("select public.ground_breakers_report_loads(null::date)"), error => error.code === "54000");
    await db.exec("reset role");
    await db.query("update public.ground_breakers_properties set status = 'Active' where id = $1", [prop]);
    for (const [worker, role, loadId] of [
      ["10000000-0000-4000-8000-000000000005", "operator", "20000000-0000-4000-8000-000000000002"],
      ["10000000-0000-4000-8000-000000000006", "laborer", "20000000-0000-4000-8000-000000000003"]
    ]) {
      await db.query("insert into auth.users values ($1)", [worker]);
      await db.query("insert into public.ground_breakers_staff_access (user_id,role,active,must_change_password) values ($1,$2,true,false)", [worker, role]);
      await db.query("insert into public.ground_breakers_driver_assignments(user_id,driver_name,truck) values ($1,$2,$3)",
        [worker, `${role} user`, `${role} truck`]);
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [worker]);
      await db.query("select set_config('request.jwt.claims',$1,false)", [JSON.stringify({ sub: worker, iat: Math.ceil(Date.now() / 1000) + 2 })]);
      await db.exec("set role authenticated");
      assert.equal((await db.query("select public.ground_breakers_staff_role() as role")).rows[0].role, role);
      assert.equal((await db.query("select * from public.ground_breakers_active_destinations()")).rows.length, 1);
      assert.equal((await db.query("select * from public.ground_breakers_materials")).rows.length, 1);
      assert.equal((await db.query("select * from public.ground_breakers_driver_assignments")).rows.length, 1);
      assert.equal((await db.query(call, [loadId, prop, material, ...args.slice(3)])).rows[0].id, loadId);
      assert.equal((await db.query("select * from public.ground_breakers_loads")).rows.length, 1);
      assert.equal((await db.query("select * from public.ground_breakers_today_loads('UTC')")).rows.length, 1);
      await assert.rejects(() => db.query("select * from public.ground_breakers_report_loads(null::date)"));
      await db.exec("reset role");
    }
  } finally { await db.close(); }
});
