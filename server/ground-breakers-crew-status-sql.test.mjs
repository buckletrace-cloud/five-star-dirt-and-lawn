import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const ids = Array.from({ length: 5 }, (_, i) => `10000000-0000-4000-8000-00000000000${i + 1}`);
const [owner, admin, driver, laborer, outsider] = ids;

test("crew status is manager-only, deactivates and restores linked sign-ins, and blocks other reactivation", async () => {
  const db = new PGlite();
  const as = async (role, sub, iat) => {
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [sub || ""]);
    await db.query("select set_config('request.jwt.claims', $1, false)", [JSON.stringify({ sub, iat })]);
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
      "ground_breakers_crew_status_preparation.sql"]) {
      await db.exec(await readFile(new URL(`../supabase/${file}`, import.meta.url), "utf8"));
    }
    for (const id of ids) await db.query("insert into auth.users values ($1)", [id]);
    await db.query(`insert into public.ground_breakers_staff_access (user_id,role,active,must_change_password) values
      ($1,'owner',true,false), ($2,'admin',true,false), ($3,'truck_driver',true,false), ($4,'laborer',true,false)`,
      [owner, admin, driver, laborer]);
    await db.exec("set role service_role");
    const save = "select public.ground_breakers_save_crew($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as id";
    const driverCrew = (await db.query(save, [owner, null, "Dee", "Driver", "T-1", "", "", "", "Truck Driver", null])).rows[0].id;
    const adminCrew = (await db.query(save, [owner, null, "Ada", "Admin", "", "", "", "", "Admin", null])).rows[0].id;
    await db.exec("reset role");
    await db.query(`insert into public.ground_breakers_login_names (username,user_id,internal_email,pin_salt,pin_hash,crew_id) values
      ('dee', $1, 'gb-20000000-0000-4000-8000-000000000001@ground-breakers.invalid', 'AAAAAAAAAAAAAAAAAAAAAA','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', $2),
      ('ada', $3, 'gb-20000000-0000-4000-8000-000000000002@ground-breakers.invalid', 'AAAAAAAAAAAAAAAAAAAAAA','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA', $4)`,
      [driver, driverCrew, admin, adminCrew]);
    await db.exec("set role service_role");
    await db.query(save, [owner, driverCrew, "Dee", "Driver", "T-1", "", "", "", "Truck Driver", driver]);

    const setStatus = "select public.ground_breakers_set_crew_status($1,$2,$3) as status";
    // New crew default to Active and managers can read the status.
    await as("authenticated", owner, Math.floor(Date.now() / 1000));
    assert.deepEqual((await db.query("select status from public.ground_breakers_crew order by last_name")).rows,
      [{ status: "Active" }, { status: "Active" }]);
    // Clients cannot call the status function or write the column directly.
    await assert.rejects(() => db.query(setStatus, [owner, driverCrew, "Inactive"]));
    await assert.rejects(() => db.query("update public.ground_breakers_crew set status = 'Inactive'"));

    // Non-managers, unknown actors, invalid values and self-changes are refused.
    await as("service_role");
    await assert.rejects(() => db.query(setStatus, [laborer, driverCrew, "Inactive"]), /Access denied/);
    await assert.rejects(() => db.query(setStatus, [outsider, driverCrew, "Inactive"]), /Access denied/);
    await assert.rejects(() => db.query(setStatus, [owner, driverCrew, "Paused"]), /Invalid request/);
    await assert.rejects(() => db.query(setStatus, [admin, adminCrew, "Inactive"]), /own status/);

    // Inactive: login switched off and old sessions fenced.
    const before = Math.floor(Date.now() / 1000);
    assert.equal((await db.query(setStatus, [admin, driverCrew, "Inactive"])).rows[0].status, "inactive");
    await as("authenticated", driver, before);
    assert.equal((await db.query("select public.ground_breakers_staff_role() as role")).rows[0].role, null);
    await as("service_role");
    assert.equal((await db.query("select count(*)::int as n from public.ground_breakers_login_identity('dee')")).rows[0].n, 0);

    // An owner PIN reset cannot switch an Inactive crew member back on.
    await assert.rejects(() => db.query("select public.ground_breakers_update_crew_login($1,$2,$3,$4,$5,$6)",
      [owner, driverCrew, driver, "dee", "BBBBBBBBBBBBBBBBBBBBBB", "BBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBBB"]), /Active before enabling/);

    // Active again: the same login works for new sessions, old sessions stay fenced.
    assert.equal((await db.query(setStatus, [owner, driverCrew, "Active"])).rows[0].status, "active");
    assert.equal((await db.query("select count(*)::int as n from public.ground_breakers_login_identity('dee')")).rows[0].n, 1);
    await as("authenticated", driver, before);
    assert.equal((await db.query("select public.ground_breakers_staff_role() as role")).rows[0].role, null);
    await as("authenticated", driver, Math.ceil(Date.now() / 1000) + 2);
    assert.equal((await db.query("select public.ground_breakers_staff_role() as role")).rows[0].role, "truck_driver");

    // Repeating the same status is harmless, every change is audited, and archived crew must be restored first.
    await as("service_role");
    assert.equal((await db.query(setStatus, [owner, driverCrew, "Active"])).rows[0].status, "active");
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int as n from public.ground_breakers_crew_status_events")).rows[0].n, 2);
    await db.exec("set role service_role");
    const version = (await db.query("select version from public.ground_breakers_archive_item_list($1,'crew',false,0) where id = $2",
      [owner, adminCrew])).rows[0].version;
    await db.query("select public.ground_breakers_set_item_archived($1,'crew',$2,$3,true)", [owner, adminCrew, version]);
    await assert.rejects(() => db.query(setStatus, [owner, adminCrew, "Inactive"]), /Restore the crew profile/);
  } finally { await db.close(); }
});
