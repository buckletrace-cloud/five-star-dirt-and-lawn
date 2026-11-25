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
    await db.exec(await readFile(new URL("../supabase/ground_breakers_contact_preparation.sql", import.meta.url), "utf8"));
    const owner = "10000000-0000-4000-8000-000000000001";
    const foreman = "10000000-0000-4000-8000-000000000002";
    const other = "10000000-0000-4000-8000-000000000003";
    await db.query("insert into auth.users values ($1), ($2), ($3)", [owner, foreman, other]);
    await db.query("insert into public.ground_breakers_inbox_members values ($1, 'owner'), ($2, 'foreman')", [owner, foreman]);
    const id = "20000000-0000-4000-8000-000000000001";
    const fingerprint = "a".repeat(64);
    const text = { kind: "quote", name: "Sample", phone: "Sample", email: "sample@example.invalid", address: "Sample", body: "Sample" };
    const photos = Array.from({ length: 5 }, () => ({ type: "image/png", data: "AQ==" }));
    const insert = "select public.ground_breakers_insert_request($1, $2, $3::jsonb, $4::jsonb) as result";
    await db.exec("set role service_role");
    const insertArgs = [id, fingerprint, JSON.stringify(text), JSON.stringify(photos)];
    assert.equal((await db.query(insert, insertArgs)).rows[0].result, "created");
    assert.equal((await db.query(insert, insertArgs)).rows[0].result, "duplicate");
    assert.equal((await db.query(insert, [id, "b".repeat(64), JSON.stringify(text), "[]"])).rows[0].result, "conflict");
    const badId = "20000000-0000-4000-8000-000000000002";
    await assert.rejects(() => db.query(insert, [badId, fingerprint, JSON.stringify(text), JSON.stringify([...photos, photos[0]])]));
    await assert.rejects(() => db.query(insert, [badId, fingerprint, JSON.stringify(text), JSON.stringify([photos[0], { type: "image/gif", data: "AQ==" }])]));
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_requests where id = $1", [badId])).rows[0].count, 0);
    assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_request_photos where request_id = $1", [badId])).rows[0].count, 0);
    await db.exec("set role anon");
    await assert.rejects(() => db.query("select * from public.ground_breakers_requests"));
    await assert.rejects(() => db.query(insert, insertArgs));
    await db.exec("reset role");
    for (const [user, visible] of [[owner, 1], [foreman, 1], [other, 0]]) {
      await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
      await db.exec("set role authenticated");
      assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_requests")).rows[0].count, visible);
      assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_request_photos")).rows[0].count, visible * 5);
      assert.equal((await db.query("select count(*)::int as count from public.ground_breakers_requests where is_read = false")).rows[0].count, user === owner ? 1 : 0);
      await assert.rejects(() => db.query(insert, insertArgs));
      await assert.rejects(() => db.query("select * from public.ground_breakers_inbox_members"));
      await assert.rejects(() => db.query("update public.ground_breakers_requests set body = 'changed'"));
      const changed = await db.query("update public.ground_breakers_requests set is_read = true returning id");
      assert.equal(changed.rows.length, visible);
      await db.exec("reset role");
    }
  } finally { await db.close(); }
});

test("local handler and adapter insert sanitized photos through isolated PostgreSQL", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      grant usage on schema auth to authenticated;`);
    await db.exec(await readFile(new URL("../supabase/ground_breakers_contact_preparation.sql", import.meta.url), "utf8"));
    await db.exec("set role service_role");
    const adapter = groundContactDependencies({
      enabled: true, siteKey: "fictional", captchaApiKey: "fictional",
      projectUrl: "https://example.supabase.co", serviceKey: "fictional",
      reserveAttempt: async () => true,
      verifyFetch: async () => Response.json({ success: true }),
      createClient: () => ({ rpc: async (name, args) => {
        assert.equal(name, "ground_breakers_insert_request");
        const result = await db.query("select public.ground_breakers_insert_request($1, $2, $3::jsonb, $4::jsonb) as result",
          [args.p_id, args.p_fingerprint, JSON.stringify(args.p_text), JSON.stringify(args.p_photos)]);
        return { data: result.rows[0].result, error: null };
      } })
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
