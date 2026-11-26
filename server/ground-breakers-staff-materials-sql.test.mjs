import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("staff materials require explicit active membership and enforce role boundaries", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon;
      create role authenticated;
      create role service_role;
      create schema auth;
      create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to authenticated;
      grant execute on function auth.uid() to authenticated;
    `);
    await db.exec(await readFile(new URL("../supabase/ground_breakers_staff_materials_preparation.sql", import.meta.url), "utf8"));
    const users = Array.from({ length: 9 }, (_, i) => `10000000-0000-4000-8000-00000000000${i + 1}`);
    for (const id of users) await db.query("insert into auth.users values ($1)", [id]);
    for (const [index, role] of ["owner", "foreman", "admin", "truck_driver", "operator", "laborer"].entries()) {
      await db.query("insert into public.ground_breakers_staff_access (user_id, role, active, must_change_password) values ($1, $2, true, false)", [users[index], role]);
    }
    await db.query("insert into public.ground_breakers_staff_access (user_id, role) values ($1, 'foreman')", [users[6]]);
    const save = "select public.ground_breakers_save_material($1, $2, $3)";
    const args = (user, name) => [user, name, name.normalize("NFC").toLowerCase()];
    await db.exec("set role service_role");
    await db.query(save, args(users[0], "Gravel"));
    await db.exec("reset role");
    await db.exec("set role anon");
    await assert.rejects(() => db.query("select * from public.ground_breakers_materials"));
    await assert.rejects(() => db.query("insert into public.ground_breakers_materials (name) values ('Sand')"));
    await db.exec("reset role");
    for (const [index, id] of users.entries()) {
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [id]);
      await db.exec("set role authenticated");
      assert.equal((await db.query("select count(*)::int as n from public.ground_breakers_materials")).rows[0].n, index < 6 ? 1 + Math.min(index, 2) : 0);
      await assert.rejects(() => db.query("select * from public.ground_breakers_staff_access"));
      await assert.rejects(() => db.query("insert into public.ground_breakers_staff_access (user_id, role, active) values ($1, 'owner', true)", [id]));
      await assert.rejects(() => db.query("update public.ground_breakers_materials set name = 'Changed'"));
      await assert.rejects(() => db.query("delete from public.ground_breakers_materials"));
      await assert.rejects(() => db.query(save, args(id, "Direct")));
      await assert.rejects(() => db.query("insert into public.ground_breakers_materials (name,name_key) values ('Direct','direct')"));
      await db.exec("reset role");
      await db.exec("set role service_role");
      if (index < 2) {
        await db.query(save, args(id, `Material ${index}`));
        await assert.rejects(() => db.query(save, args(id, "gRaVeL")));
        await assert.rejects(() => db.query(save, args(id, " ")));
        await assert.rejects(() => db.query(save, args(id, "a".repeat(101))));
      } else {
        await assert.rejects(() => db.query(save, args(id, "Unauthorized")));
      }
      await db.exec("reset role");
    }
    await db.query("update public.ground_breakers_staff_access set active = false where user_id = $1", [users[0]]);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [users[0]]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select count(*)::int as n from public.ground_breakers_materials")).rows[0].n, 0);
    await assert.rejects(() => db.query(save, args(users[0], "Revoked")));
    await db.exec("reset role");
    await db.exec("set role service_role");
    await assert.rejects(() => db.query(save, args(users[0], "Revoked")));
    await db.exec("reset role");
    await db.query("update public.ground_breakers_staff_access set must_change_password = true where user_id = $1", [users[1]]);
    await db.exec("set role service_role");
    await assert.rejects(() => db.query(save, args(users[1], "Temporary Password")));
    await db.exec("reset role");
    await db.query("update public.ground_breakers_staff_access set must_change_password = false where user_id = $1", [users[1]]);
    await db.exec("set role service_role");
    await db.query(save, args(users[1], "\u00e9"));
    await assert.rejects(() => db.query(save, args(users[1], "e\u0301")));
    await db.query(save, args(users[1], "\u0130"));
    await assert.rejects(() => db.query(save, args(users[1], "i\u0307")));
    await assert.rejects(() => db.query(save, args(users[1], "\u00a0Sand")));
    await assert.rejects(() => db.query(save, args(users[1], "Sand\n")));
    await db.query(save, args(users[1], "😀".repeat(50)));
    await assert.rejects(() => db.query(save, args(users[1], "😀".repeat(51))));
  } finally { await db.close(); }
});
