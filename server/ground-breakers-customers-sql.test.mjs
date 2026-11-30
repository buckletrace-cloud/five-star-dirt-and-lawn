import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const ids = Array.from({ length: 3 }, (_, i) => `10000000-0000-4000-8000-00000000000${i + 1}`);
const [admin, driver, stranger] = ids;
const request = "40000000-0000-4000-8000-000000000001";

test("customers are manager-only, can come from one message or quote each, and mark it read", async () => {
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
    for (const file of ["ground_breakers_staff_materials_preparation.sql", "ground_breakers_contact_preparation.sql",
      "ground_breakers_customers_preparation.sql"]) {
      await db.exec(await readFile(new URL(`../supabase/${file}`, import.meta.url), "utf8"));
    }
    for (const id of ids) await db.query("insert into auth.users values ($1)", [id]);
    await db.query(`insert into public.ground_breakers_staff_access (user_id,role,active,must_change_password) values
      ($1,'admin',true,false), ($2,'truck_driver',true,false)`, [admin, driver]);
    await db.query(`insert into public.ground_breakers_requests (id,fingerprint,kind,name,phone,email,address,body)
      values ($1, repeat('a', 64), 'quote', 'Pat Example', '417-555-0100', 'pat@example.invalid', '1 Example Rd', 'Need a building pad.')`, [request]);

    const save = "select public.ground_breakers_save_customer($1,$2,$3,$4,$5,$6,$7,$8,$9) as id";
    // Clients cannot call the save function or write the table; drivers and strangers cannot read customers.
    await as("authenticated", admin);
    await assert.rejects(() => db.query(save, [admin, null, null, "X", "", "", "", "", ""]));
    await assert.rejects(() => db.query("insert into public.ground_breakers_customers (name) values ('X')"));
    await as("service_role");
    await assert.rejects(() => db.query(save, [driver, null, null, "X", "", "", "", "", ""]), /Access denied/);
    await assert.rejects(() => db.query(save, [admin, null, null, " ", "", "", "", "", ""]), /Name is required/);
    await assert.rejects(() => db.query(save, [admin, null, null, "X", "", "", "", "ABCDEFGHIJK", ""]));

    // Make a customer from the quote: copies details, links it, marks the quote read; a second conversion is refused.
    const fromQuote = (await db.query(save, [admin, null, request, "Pat Example", "417-555-0100", "pat@example.invalid",
      "1 Example Rd", "GB-101", "Need a building pad."])).rows[0].id;
    await assert.rejects(() => db.query(save, [admin, null, request, "Pat Again", "", "", "", "", ""]));
    const manual = (await db.query(save, [admin, null, null, "Lee Sample", "", "", "", "", ""])).rows[0].id;
    await db.query(save, [admin, manual, null, "Lee Sample", "417-555-0141", "", "22 Sample Ln", "", "Repeat customer"]);
    await db.exec("reset role");
    assert.equal((await db.query("select is_read from public.ground_breakers_requests where id = $1", [request])).rows[0].is_read, true);
    assert.deepEqual((await db.query("select pid, source_request_id, source_kind from public.ground_breakers_customers where id = $1", [fromQuote])).rows[0],
      { pid: "GB-101", source_request_id: request, source_kind: "quote" });

    // Managers read customers, including the link back to the quote; others see nothing.
    await as("authenticated", admin);
    assert.equal((await db.query("select * from public.ground_breakers_customers")).rows.length, 2);
    await as("authenticated", driver);
    assert.equal((await db.query("select * from public.ground_breakers_customers")).rows.length, 0);
    await as("authenticated", stranger);
    assert.equal((await db.query("select * from public.ground_breakers_customers")).rows.length, 0);
    await as("anon");
    await assert.rejects(() => db.query("select * from public.ground_breakers_customers"));
  } finally { await db.close(); }
});
