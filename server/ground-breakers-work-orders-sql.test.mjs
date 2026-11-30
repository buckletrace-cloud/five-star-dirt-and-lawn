import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const ids = Array.from({ length: 3 }, (_, i) => `10000000-0000-4000-8000-00000000000${i + 1}`);
const [admin, driver, stranger] = ids;

test("equipment and work orders: manager-only, numbered with matching invoices, quotes, links and status", async () => {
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
      "ground_breakers_loads_preparation.sql", "ground_breakers_login_preparation.sql", "ground_breakers_crew_preparation.sql",
      "ground_breakers_contact_preparation.sql", "ground_breakers_customers_preparation.sql",
      "ground_breakers_equipment_work_orders_preparation.sql"]) {
      await db.exec(await readFile(new URL(`../supabase/${file}`, import.meta.url), "utf8"));
    }
    for (const id of ids) await db.query("insert into auth.users values ($1)", [id]);
    await db.query(`insert into public.ground_breakers_staff_access (user_id,role,active,must_change_password) values
      ($1,'admin',true,false), ($2,'truck_driver',true,false)`, [admin, driver]);
    await db.exec("set role service_role");
    const crew = (await db.query("select public.ground_breakers_save_crew($1,null,'Dee','Driver','T-12','','','','Truck Driver',null) as id", [admin])).rows[0].id;
    const customer = (await db.query("select public.ground_breakers_save_customer($1,null,null,'Pat Example','417-555-0100','pat@example.invalid','1 Example Rd','GB-101','') as id", [admin])).rows[0].id;
    const saveEquipment = "select public.ground_breakers_save_equipment($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as id";
    const excavator = (await db.query(saveEquipment, [admin, null, "E-1", "Excavator", "Caterpillar", "320", 2019, "CAT0320X", "Available", ""])).rows[0].id;
    const skid = (await db.query(saveEquipment, [admin, null, "S-2", "Skid Steer", "Bobcat", "T770", 2021, "", "In Use", ""])).rows[0].id;
    await assert.rejects(() => db.query(saveEquipment, [driver, null, "X", "Truck", "", "", null, "", "Available", ""]), /Access denied/);
    await assert.rejects(() => db.query(saveEquipment, [admin, null, "X", " ", "", "", null, "", "Available", ""]));
    await assert.rejects(() => db.query(saveEquipment, [admin, null, "X", "Truck", "", "", 1800, "", "Available", ""]));
    await assert.rejects(() => db.query(saveEquipment, [admin, null, "X", "Truck", "", "", null, "", "Lost", ""]));

    const save = "select public.ground_breakers_save_work_order($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) as id";
    const args = (id, status, equipment, crewIds, quote) => [admin, id, status, customer, "Pat Example", "417-555-0100",
      "pat@example.invalid", "1 Example Rd", "GB-101", "Building pad 60x40", "Gate code 1234", "2026-12-02", equipment, crewIds, quote];
    const first = (await db.query(save, args(null, "Open", [excavator, skid, skid], [crew], 4850.5))).rows[0].id;
    const second = (await db.query(save, args(null, "In-Progress", [], [], null))).rows[0].id;
    await db.exec("reset role");
    const rows = (await db.query(`select number, invoice_number, quote_amount::text as quote, status, closed_at from public.ground_breakers_work_orders order by number`)).rows;
    assert.deepEqual(rows.map(row => [Number(row.number), row.invoice_number, row.quote, row.status]),
      [[1001, "INV-1001", "4850.50", "Open"], [1002, "INV-1002", null, "In-Progress"]]);
    assert.equal((await db.query("select count(*)::int as n from public.ground_breakers_work_order_equipment where work_order_id = $1", [first])).rows[0].n, 2);
    assert.equal((await db.query("select count(*)::int as n from public.ground_breakers_work_order_crew where work_order_id = $1", [first])).rows[0].n, 1);

    await db.exec("set role service_role");
    await assert.rejects(() => db.query(save, args(null, "Open", [], [], -1)));
    await assert.rejects(() => db.query(save, args(null, "Open", [], [], 100000000)));
    await assert.rejects(() => db.query(save, args(null, "Done", [], [], null)));
    await assert.rejects(() => db.query(save, [...args(null, "Open", [], [], null)].map((v, i) => i === 9 ? " " : v)));
    await assert.rejects(() => db.query(save, args(null, "Open", ["20000000-0000-4000-8000-000000000999"], [], null)));
    // Editing replaces the equipment/crew lists and keeps the invoice number; closing stamps closed_at.
    await db.query(save, args(first, "Closed", [skid], [], 5100));
    assert.equal((await db.query("select public.ground_breakers_set_work_order_status($1,$2,'In-Progress') as s", [admin, second])).rows[0].s, "In-Progress");
    await assert.rejects(() => db.query("select public.ground_breakers_set_work_order_status($1,$2,'Paused')", [admin, second]));
    await assert.rejects(() => db.query("select public.ground_breakers_set_work_order_status($1,$2,'Closed')", [driver, second]), /Access denied/);
    await db.exec("reset role");
    const closed = (await db.query("select invoice_number, quote_amount::text as quote, closed_at is not null as closed from public.ground_breakers_work_orders where id = $1", [first])).rows[0];
    assert.deepEqual(closed, { invoice_number: "INV-1001", quote: "5100.00", closed: true });
    assert.equal((await db.query("select count(*)::int as n from public.ground_breakers_work_order_equipment where work_order_id = $1", [first])).rows[0].n, 1);

    // Managers read; drivers, strangers and anonymous visitors do not; nobody writes directly.
    await as("authenticated", admin);
    assert.equal((await db.query("select * from public.ground_breakers_work_orders")).rows.length, 2);
    assert.equal((await db.query("select * from public.ground_breakers_equipment")).rows.length, 2);
    await assert.rejects(() => db.query("update public.ground_breakers_work_orders set quote_amount = 1"));
    await assert.rejects(() => db.query(save, args(null, "Open", [], [], null)));
    await as("authenticated", driver);
    assert.equal((await db.query("select * from public.ground_breakers_work_orders")).rows.length, 0);
    assert.equal((await db.query("select * from public.ground_breakers_equipment")).rows.length, 0);
    await as("authenticated", stranger);
    assert.equal((await db.query("select * from public.ground_breakers_work_orders")).rows.length, 0);
    await as("anon");
    await assert.rejects(() => db.query("select * from public.ground_breakers_work_orders"));
  } finally { await db.close(); }
});
