import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("credential reset reservation quarantines access and serializes pending provider mutations", async () => {
  const db = new PGlite();
  const user = "10000000-0000-4000-8000-000000000001";
  const owner = "10000000-0000-4000-8000-000000000002";
  const actor = "10000000-0000-4000-8000-000000000003";
  const op = "20000000-0000-4000-8000-000000000001";
  const next = "20000000-0000-4000-8000-000000000002";
  const begin = (operation, target = user) => db.query(
    "select public.ground_breakers_begin_credential_reset($1,$2,$3)", [operation, actor, target]);
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('test.user_id', true), '')::uuid $$;`);
    for (const file of ["ground_breakers_staff_materials_preparation.sql", "ground_breakers_login_preparation.sql",
      "ground_breakers_credential_reset_preparation.sql"]) {
      await db.exec(await readFile(new URL(`../supabase/${file}`, import.meta.url), "utf8"));
    }
    await db.query("insert into auth.users values ($1), ($2)", [user, owner]);
    await db.query("insert into public.ground_breakers_staff_access (user_id,role,active,must_change_password) values ($1,'admin',true,false), ($2,'owner',true,false)", [user, owner]);
    await db.query(`insert into public.ground_breakers_login_names
      (username,user_id,internal_email,pin_salt,pin_hash) values
      ('fictional.admin',$1,$2,'AAAAAAAAAAAAAAAAAAAAAA','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'),
      ('fictional.owner',$3,$4,'AAAAAAAAAAAAAAAAAAAAAA','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')`, [
      user, "gb-30000000-0000-4000-8000-000000000001@ground-breakers.invalid",
      owner, "gb-30000000-0000-4000-8000-000000000002@ground-breakers.invalid"
    ]);
    await db.query("select set_config('test.user_id', $1, false)", [user]);
    assert.equal((await db.query("select public.ground_breakers_staff_role() as role")).rows[0].role, "admin");
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await assert.rejects(() => begin(op));
      await assert.rejects(() => db.query("select * from public.ground_breakers_credential_resets"));
      await assert.rejects(() => db.query("select public.ground_breakers_confirm_credential_reset($1)", [op]));
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    await assert.rejects(() => begin(op, owner));
    await begin(op);
    assert.equal((await db.query("select * from public.ground_breakers_login_identity('fictional.admin')")).rows.length, 0);
    await assert.rejects(() => begin(next));
    await assert.rejects(() => begin(op));
    await db.exec("reset role");
    assert.equal((await db.query("select public.ground_breakers_staff_role() as role")).rows[0].role, null);
    assert.equal((await db.query("select must_change_password from public.ground_breakers_staff_access where user_id = $1", [user])).rows[0].must_change_password, true);
    const pending = (await db.query("select operation_id, actor_id, target_id, state from public.ground_breakers_credential_resets")).rows;
    assert.deepEqual(pending, [{ operation_id: op, actor_id: actor, target_id: user, state: "pending" }]);
    await db.exec("set role service_role");
    await assert.rejects(() => db.query("select public.ground_breakers_confirm_credential_reset($1)", [next]));
    await db.query("select public.ground_breakers_confirm_credential_reset($1)", [op]);
    await assert.rejects(() => db.query("select public.ground_breakers_confirm_credential_reset($1)", [op]));
    await begin(next);
    await db.exec("reset role");
    assert.equal((await db.query("select public.ground_breakers_staff_role() as role")).rows[0].role, null);
  } finally { await db.close(); }
});
