import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("contact setup preserves crew positions when applied and reapplied", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      create table public.five_star_admins (user_id uuid primary key);
      create table public.five_star_crew (
        position text not null,
        constraint five_star_crew_position_check
          check (position in ('Owner', 'Foreman', 'Lawn Care', 'SOD', 'Truck Driver'))
      );
    `);
    const sql = await readFile(new URL("../supabase/five_star_customer_requests.sql", import.meta.url), "utf8");
    await db.exec(sql);
    await db.exec("insert into public.five_star_crew (position) values ('Foreman')");
    await db.exec(sql);
    assert.equal((await db.query("select count(*)::int as count from public.five_star_crew where position = 'Foreman'")).rows[0].count, 1);
    await db.exec("insert into public.five_star_crew (position) values ('Foreman')");
    await assert.rejects(() => db.exec("insert into public.five_star_crew (position) values ('Unrecognized')"));
  } finally {
    await db.close();
  }
});
