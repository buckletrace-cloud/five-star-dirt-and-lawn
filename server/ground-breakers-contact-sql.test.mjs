import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import sharp from "sharp";
import { handleGroundContact } from "./ground-breakers-contact-handler.mjs";
import { groundContactDependencies } from "./ground-breakers-contact-adapter.mjs";

test("isolated PostgreSQL enforces inbox permissions and atomic request/photo insertion", async () => {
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
    await db.exec(await readFile(new URL("../supabase/ground_breakers_contact_preparation.sql", import.meta.url), "utf8"));
    const owner = "10000000-0000-4000-8000-000000000001";
    const foreman = "10000000-0000-4000-8000-000000000002";
    const other = "10000000-0000-4000-8000-000000000003";
    const admin = "10000000-0000-4000-8000-000000000004";
    const driver = "10000000-0000-4000-8000-000000000005";
    await db.query("insert into auth.users values ($1), ($2), ($3), ($4), ($5)", [owner, foreman, other, admin, driver]);
    await db.query("insert into public.ground_breakers_staff_access (user_id, role, active, must_change_password) values ($1, 'owner', true, false), ($2, 'foreman', true, false), ($3, 'admin', true, false), ($4, 'truck_driver', true, false)", [owner, foreman, admin, driver]);
    const id = "20000000-0000-4000-8000-000000000001";
    const fingerprint = "a".repeat(64);
    const text = { kind: "quote", name: "Sample", phone: "Sample", email: "sample@example.invalid", address: "Sample", body: "Sample" };
    const insert = "select public.ground_breakers_insert_request($1, $2, $3, $4::jsonb, $5::jsonb) as result";
    const begin = "select public.ground_breakers_begin_attempt($1, $2, $3, $4::smallint)";
    const attempt = suffix => `40000000-0000-4000-8000-00000000000${suffix}`;
    const photos = (attemptId, count = 5) => Array.from({ length: count }, (_, n) =>
      ({ type: "image/png", key: `ground-breakers/${attemptId}/${n}` }));
    await db.exec("set role service_role");
    await db.query(begin, [attempt(1), id, fingerprint, 5]);
    const insertArgs = [attempt(1), id, fingerprint, JSON.stringify(text), JSON.stringify(photos(attempt(1)))];
    assert.equal((await db.query(insert, insertArgs)).rows[0].result, "created");
    await db.query(begin, [attempt(2), id, fingerprint, 0]);
    assert.equal((await db.query(insert, [attempt(2), id, fingerprint, JSON.stringify(text), "[]"])).rows[0].result, "duplicate");
    await db.query(begin, [attempt(3), id, "b".repeat(64), 0]);
    assert.equal((await db.query(insert, [attempt(3), id, "b".repeat(64), JSON.stringify(text), "[]"])).rows[0].result, "conflict");
    const badId = "20000000-0000-4000-8000-000000000002";
    await assert.rejects(() => db.query(begin, [attempt(4), badId, fingerprint, 6]));
    await db.query(begin, [attempt(4), badId, fingerprint, 2]);
    const invalid = photos(attempt(4), 2); invalid[1].type = "image/gif";
    await assert.rejects(() => db.query(insert, [attempt(4), badId, fingerprint, JSON.stringify(text), JSON.stringify(invalid)]));
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_requests where id = $1", [badId])).rows[0].count, 0);
    assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_request_photos where request_id = $1", [badId])).rows[0].count, 0);
    await db.exec("set role anon");
    await assert.rejects(() => db.query("select * from public.ground_breakers_requests"));
    await assert.rejects(() => db.query(insert, insertArgs));
    await db.exec("reset role");
    for (const [user, visible] of [[owner, 1], [foreman, 1], [admin, 1], [driver, 0], [other, 0]]) {
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
      await db.exec("set role authenticated");
      assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_requests")).rows[0].count, visible);
      assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_request_photos")).rows[0].count, visible * 5);
      assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_inbox_identity()")).rows[0].count, visible);
      assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_requests where is_read = false")).rows[0].count, user === owner ? 1 : 0);
      await assert.rejects(() => db.query(insert, insertArgs));
      await assert.rejects(() => db.query("select * from public.ground_breakers_staff_access"));
      await assert.rejects(() => db.query("update public.ground_breakers_requests set body = 'changed'"));
      const changed = await db.query("update public.ground_breakers_requests set is_read = true returning id");
      assert.equal(changed.rows.length, visible);
      await db.exec("reset role");
    }
    await db.query("update public.ground_breakers_staff_access set must_change_password = true where user_id = $1", [admin]);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [admin]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_requests")).rows[0].count, 0);
    assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_request_photos")).rows[0].count, 0);
    assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_inbox_identity()")).rows[0].count, 0);
    assert.equal((await db.query("update public.ground_breakers_requests set is_read = false returning id")).rows.length, 0);
    await db.exec("reset role");
    await db.query("update public.ground_breakers_staff_access set active = false, must_change_password = false where user_id = $1", [admin]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_inbox_identity()")).rows[0].count, 0);
    await db.exec("reset role");
    await db.query("update public.ground_breakers_staff_access set active = true, role = 'truck_driver' where user_id = $1", [admin]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_inbox_identity()")).rows[0].count, 0);
    assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_request_photos")).rows[0].count, 0);
  } finally { await db.close(); }
});

test("local handler and adapter insert sanitized photos through isolated PostgreSQL", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      grant usage on schema auth to authenticated;`);
    await db.exec(await readFile(new URL("../supabase/ground_breakers_staff_materials_preparation.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../supabase/ground_breakers_contact_preparation.sql", import.meta.url), "utf8"));
    await db.exec("set role service_role");
    const adapter = groundContactDependencies({
      enabled: true, turnstileSecret: "fictional", turnstileHostname: "example.invalid",
      projectUrl: "https://example.supabase.co", serviceKey: "fictional",
      privateBucket: "fictional-photos", cleanupReady: async () => true, reserveAttempt: async () => true,
      verifyFetch: async () => Response.json({ success: true, hostname: "example.invalid", action: "ground-breakers-contact" }),
      createClient: () => ({
        storage: { getBucket: async () => ({ data: { public: false } }),
          from: () => ({ upload: async () => ({}), remove: async () => ({}) }) },
        rpc: async (name, args) => {
          if (name === "ground_breakers_begin_attempt") {
            await db.query("select public.ground_breakers_begin_attempt($1,$2,$3,$4::smallint)",
              [args.p_attempt, args.p_request, args.p_fingerprint, args.p_count]);
            return { data: null, error: null };
          }
          assert.equal(name, "ground_breakers_insert_request");
          const result = await db.query("select public.ground_breakers_insert_request($1,$2,$3,$4::jsonb,$5::jsonb) as result",
            [args.p_attempt, args.p_id, args.p_fingerprint, JSON.stringify(args.p_text), JSON.stringify(args.p_photos)]);
          return { data: result.rows[0].result, error: null };
        }
      })
    });
    const photo = await sharp({ create: { width: 3, height: 3, channels: 3, background: "#123456" } }).png().toBuffer();
    const form = () => {
      const body = new FormData();
      for (const [key, value] of Object.entries({
        kind: "quote", name: "Sample", phone: "Sample", email: "sample@example.invalid",
        address: "Sample", body: "Sample", captcha: "sample",
        request_id: "30000000-0000-4000-8000-000000000001"
      })) body.append(key, value);
      body.append("photo", new File([photo], "sample.png", { type: "image/png" }));
      return new Request("https://example.invalid/", { method: "POST", body });
    };
    assert.equal((await handleGroundContact(form(), adapter)).status, 200);
    assert.equal((await handleGroundContact(form(), adapter)).status, 200);
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_requests")).rows[0].count, 1);
    assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_request_photos")).rows[0].count, 1);
  } finally { await db.close(); }
});
