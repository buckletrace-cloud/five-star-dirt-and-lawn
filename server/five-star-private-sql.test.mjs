import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import sharp from "sharp";
import { handleFiveStarPrivateRoute } from "./five-star-private-routes.mjs";
import { fiveStarContactDependencies } from "./ground-breakers-contact-adapter.mjs";

test("private photo draft preserves legacy requests, limits access and supports idempotent finalization", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$;
      grant usage on schema auth to authenticated;
      grant execute on function auth.uid() to authenticated;
      create table public.five_star_admins (user_id uuid primary key);
      alter table public.five_star_admins enable row level security;
      grant select on public.five_star_admins to authenticated;
      create policy own_admin on public.five_star_admins for select to authenticated using (user_id = auth.uid());
      create table public.five_star_crew (position text);
    `);
    const read = name => readFile(new URL(`../supabase/${name}`, import.meta.url), "utf8");
    await db.exec(await read("five_star_customer_requests.sql"));
    const legacy = "10000000-0000-4000-8000-000000000001";
    await db.query(`insert into public.five_star_customer_requests (id,kind,name,phone,email,address,body,photos)
      values ($1,'quote','Sample','Sample','sample@example.invalid','Sample','Sample',$2::jsonb)`,
      [legacy, JSON.stringify(["data:image/png;base64,YQ=="])]);
    await db.exec(await read("five_star_private_quote_preparation.sql"));
    assert.equal((await db.query("select has_column_privilege('anon','public.five_star_customer_requests','photos','INSERT') as allowed")).rows[0].allowed, true);
    await db.exec("set role service_role");
    const budget = (await db.query("select public.five_star_contact_reserve_attempt() as allowed from generate_series(1,121)")).rows;
    assert.equal(budget.filter(row => row.allowed).length, 120);
    assert.equal(budget[120].allowed, false);
    await db.exec("reset role");
    await db.exec("update public.five_star_contact_attempt_budget set window_started_at = clock_timestamp() - interval '11 minutes'");
    await db.exec("set role service_role");
    assert.equal((await db.query("select public.five_star_contact_reserve_attempt() as allowed")).rows[0].allowed, true);
    await db.exec("reset role");
    await db.exec("set role anon");
    await assert.rejects(() => db.query("select public.five_star_contact_reserve_attempt()"));
    await db.exec("reset role");
    assert.deepEqual((await db.query("select photos from public.five_star_customer_requests where id=$1", [legacy])).rows[0].photos,
      ["data:image/png;base64,YQ=="]);
    const owner = "20000000-0000-4000-8000-000000000001";
    const stranger = "20000000-0000-4000-8000-000000000002";
    await db.query("insert into public.five_star_admins values ($1)", [owner]);
    const id = "30000000-0000-4000-8000-000000000001", hash = "a".repeat(64);
    const attempt = suffix => `40000000-0000-4000-8000-00000000000${suffix}`;
    const text = JSON.stringify({ kind: "quote", name: "Sample", phone: "Sample",
      email: "sample@example.invalid", address: "Sample", body: "Sample" });
    const begin = "select public.five_star_quote_begin_attempt($1,$2,$3,$4::smallint)";
    const finalize = "select public.five_star_quote_finalize($1,$2,$3,$4::jsonb,$5::jsonb) as result";
    const metadata = (a, count) => JSON.stringify(Array.from({ length: count }, (_, position) =>
      ({ type: "image/png", key: `five-star/${a}/${position}` })));
    await db.exec("set role service_role");
    await db.query(begin, [attempt(1), id, hash, 3]);
    assert.equal((await db.query(finalize, [attempt(1), id, hash, text, metadata(attempt(1), 3)])).rows[0].result, "created");
    await db.query(begin, [attempt(2), id, hash, 0]);
    assert.equal((await db.query(finalize, [attempt(2), id, hash, text, "[]"])).rows[0].result, "duplicate");
    await db.query(begin, [attempt(3), legacy, hash, 0]);
    assert.equal((await db.query(finalize, [attempt(3), legacy, hash, text, "[]"])).rows[0].result, "conflict");
    await assert.rejects(() => db.query(begin, [attempt(4), id, hash, 4]));
    const failed = "30000000-0000-4000-8000-000000000002";
    await db.query(begin, [attempt(4), failed, hash, 1]);
    await assert.rejects(() => db.query(finalize, [attempt(4), failed, hash, text, '[{"type":"image/png","key":"wrong"}]']));
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int as n from public.five_star_customer_requests where id=$1", [failed])).rows[0].n, 0);
    await db.exec("set role anon");
    await assert.rejects(() => db.query("select * from public.five_star_quote_photo_objects"));
    await assert.rejects(() => db.query(begin, [attempt(4), failed, hash, 0]));
    await db.exec("reset role");
    for (const [user, count] of [[owner, 3], [stranger, 0]]) {
      await db.query("select set_config('request.jwt.claim.sub',$1,false)", [user]);
      await db.exec("set role authenticated");
      assert.equal((await db.query("select count(*)::int as n from public.five_star_quote_photo_objects")).rows[0].n, count);
      await assert.rejects(() => db.query("select * from public.five_star_quote_photo_attempts"));
      await db.exec("reset role");
    }
    await db.exec(await read("five_star_private_quote_cutover.sql"));
    assert.equal((await db.query("select has_column_privilege('anon','public.five_star_customer_requests','photos','INSERT') as allowed")).rows[0].allowed, false);
    assert.equal((await db.query("select photos from public.five_star_customer_requests where id=$1", [legacy])).rows[0].photos.length, 1);
    await db.exec("set role service_role");
    const newId = "30000000-0000-4000-8000-000000000003";
    await db.query(begin, [attempt(5), newId, hash, 0]);
    assert.equal((await db.query(finalize, [attempt(5), newId, hash, text, "[]"])).rows[0].result, "created");
  } finally { await db.close(); }
});

test("protected request writes a private object and commits metadata once on retry", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;
      create table public.five_star_admins (user_id uuid primary key); create table public.five_star_crew (position text);`);
    await db.exec(await readFile(new URL("../supabase/five_star_customer_requests.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../supabase/five_star_private_quote_preparation.sql", import.meta.url), "utf8"));
    await db.exec("set role service_role");
    const objects = new Map();
    const adapter = fiveStarContactDependencies({
      enabled: true, turnstileSecret: "fictional", turnstileHostname: "example.invalid", projectUrl: "https://example.supabase.co",
      serviceKey: "fictional", privateBucket: "Quote Photos", reserveAttempt: async () => true,
      cleanupReady: async () => true, verifyFetch: async () => Response.json({ success: true, hostname: "example.invalid", action: "five-star-contact" }),
      createClient: () => ({
        storage: { getBucket: async () => ({ data: { public: false } }), from: name => {
          assert.equal(name, "Quote Photos");
          return {
            upload: async (key, bytes) => { objects.set(key, bytes); return {}; },
            remove: async keys => { keys.forEach(key => objects.delete(key)); return {}; }
          };
        } },
        rpc: async (name, args) => {
          if (name === "five_star_quote_begin_attempt") {
            await db.query("select public.five_star_quote_begin_attempt($1,$2,$3,$4::smallint)",
              [args.p_attempt, args.p_request, args.p_fingerprint, args.p_count]);
            return {};
          }
          assert.equal(name, "five_star_quote_finalize");
          const result = await db.query("select public.five_star_quote_finalize($1,$2,$3,$4::jsonb,$5::jsonb) as result",
            [args.p_attempt, args.p_id, args.p_fingerprint, JSON.stringify(args.p_text), JSON.stringify(args.p_photos)]);
          return { data: result.rows[0].result };
        }
      })
    });
    const bytes = await sharp({ create: { width: 3, height: 3, channels: 3, background: "#123456" } }).png().toBuffer();
    const submit = () => {
      const body = new FormData();
      for (const [key, value] of Object.entries({ kind: "quote", name: "Sample", phone: "Sample",
        email: "sample@example.invalid", address: "Sample", body: "Sample", captcha: "sample",
        request_id: "30000000-0000-4000-8000-000000000001" })) body.append(key, value);
      body.append("photo", new File([bytes], "sample.png", { type: "image/png" }));
      return handleFiveStarPrivateRoute(new Request("https://example.invalid/contact", { method: "POST", body }),
        { enabled: true, contact: adapter });
    };
    assert.equal((await submit()).status, 200);
    assert.equal((await submit()).status, 200);
    assert.equal(objects.size, 1);
    await db.exec("reset role");
    const result = await db.query("select object_key from public.five_star_quote_photo_objects");
    assert.equal(result.rows.length, 1);
    assert.equal(objects.has(result.rows[0].object_key), true);
    assert.deepEqual((await db.query("select photos from public.five_star_customer_requests")).rows[0].photos, []);
  } finally { await db.close(); }
});
