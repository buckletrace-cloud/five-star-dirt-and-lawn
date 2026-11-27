import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { handleGroundRoute } from "./ground-breakers-routes.mjs";
import { groundLoginDependencies, hashGroundPin } from "./ground-breakers-login.mjs";
import { createGroundBreakersHost } from "./ground-breakers-host.mjs";

const user = "10000000-0000-4000-8000-000000000001";
const email = "gb-20000000-0000-4000-8000-000000000001@ground-breakers.invalid";
const pinPepper = "fictional-pin-pepper-that-is-more-than-32-characters";
const post = (body = { username: " Sample.User ", pin: "1234" }) => {
  const json = JSON.stringify(body);
  return new Request("https://example.invalid/auth/sign-in", { method: "POST",
    headers: { "content-type": "application/json", "content-length": String(Buffer.byteLength(json)) }, body: json });
};

test("sign-in fails closed and never exposes identity or provider session fields", async () => {
  assert.equal((await handleGroundRoute(post(), { enabled: true })).status, 503);
  let attempts = 0, calls = 0;
  const login = { enabled: true, reserveAttempt: async () => { attempts++; return true; },
    signIn: async (name, pin) => {
      calls++; assert.equal(name, "sample.user"); assert.equal(pin, "1234");
      return { accessToken: "fictional-token", expiresAt: 2000000000, internalEmail: email, refreshToken: "private" };
    } };
  const deps = { enabled: true, login };
  const response = await handleGroundRoute(post(), deps);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { access_token: "fictional-token", expires_at: 2000000000 });
  assert.equal(response.headers.get("cache-control"), "no-store");
  login.signIn = async () => ({ accessToken: "fictional-token", expiresAt: 2000000000 });
  assert.deepEqual(await (await handleGroundRoute(post(), deps)).json(),
    { access_token: "fictional-token", expires_at: 2000000000 });
  assert.equal((await handleGroundRoute(post({ username: "bad space", pin: "1234" }), deps)).status, 400);
  assert.equal((await handleGroundRoute(post({ username: "sample", pin: "12x4" }), deps)).status, 400);
  assert.equal((await handleGroundRoute(post({ username: "sample", pin: "1234", extra: true }), deps)).status, 400);
  assert.equal(attempts, 5); assert.equal(calls, 1);
  login.reserveAttempt = async () => false;
  assert.equal((await handleGroundRoute(post(), deps)).status, 429);
  login.reserveAttempt = async () => { throw new Error("offline"); };
  assert.equal((await handleGroundRoute(post(), deps)).status, 503);
  login.reserveAttempt = async () => true;
  login.signIn = async () => null;
  assert.equal((await handleGroundRoute(post(), deps)).status, 401);
  login.signIn = async () => { throw new Error("offline"); };
  assert.equal((await handleGroundRoute(post(), deps)).status, 503);
  login.signIn = async () => ({ accessToken: "expired", expiresAt: 1 });
  assert.equal((await handleGroundRoute(post(), deps)).status, 503);
  assert.equal((await handleGroundRoute(new Request("https://example.invalid/auth/sign-in"), deps)).status, 503);
});

test("PIN adapter checks the stored hash and establishes only the mapped provider identity", async () => {
  const credentials = await hashGroundPin("1234", pinPepper, Buffer.alloc(16, 7));
  let rows = [{ user_id: user, internal_email: email, pin_salt: credentials.salt, pin_hash: credentials.hash }];
  let generatedEmail, verified = user, serviceCalls = 0;
  const createClient = (_url, key) => {
    if (key === "fictional-service") {
      return {
        rpc: async () => { serviceCalls++; return { data: rows }; },
        auth: { admin: { generateLink: async ({ email: value }) => {
          generatedEmail = value;
          return { data: { properties: { hashed_token: "fictional-hash" } } };
        } } }
      };
    }
    return {
      auth: { verifyOtp: async ({ token_hash, type }) => {
        assert.equal(token_hash, "fictional-hash"); assert.equal(type, "magiclink");
        return { data: { user: { id: verified }, session: { access_token: "fictional-token", expires_at: 2000000000 } } };
      } }
    };
  };
  const options = { enabled: true, projectUrl: "https://example.supabase.co", anonKey: "fictional",
    serviceKey: "fictional-service", pinPepper, reserveAttempt: async () => true, createClient };
  assert.equal(groundLoginDependencies({ ...options, reserveAttempt: undefined }).enabled, false);
  const adapter = groundLoginDependencies(options);
  assert.deepEqual(await adapter.signIn("sample.user", "1234"), { accessToken: "fictional-token", expiresAt: 2000000000 });
  assert.equal(generatedEmail, email);
  verified = "10000000-0000-4000-8000-000000000002";
  await assert.rejects(() => adapter.signIn("sample.user", "1234"));
  rows = [];
  assert.equal(await adapter.signIn("unknown", "1234"), null);
  assert.equal(serviceCalls, 3);
  rows = [{ user_id: user, internal_email: email, pin_salt: credentials.salt, pin_hash: credentials.hash }];
  assert.equal(await adapter.signIn("sample.user", "9999"), null);
  assert.equal(groundLoginDependencies({ ...options, pinPepper: "short" }).enabled, false);
});

test("private login mapping rejects direct clients and immediately excludes suspended staff", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$ select null::uuid $$;`);
    await db.exec(await readFile(new URL("../supabase/ground_breakers_staff_materials_preparation.sql", import.meta.url), "utf8"));
    await db.exec(await readFile(new URL("../supabase/ground_breakers_login_preparation.sql", import.meta.url), "utf8"));
    await db.query("insert into auth.users values ($1)", [user]);
    await db.query("insert into public.ground_breakers_staff_access (user_id,role,active,must_change_password) values ($1,'admin',true,false)", [user]);
    const credentials = await hashGroundPin("1234", pinPepper, Buffer.alloc(16, 7));
    await db.query(`insert into public.ground_breakers_login_names
      (username,user_id,internal_email,pin_salt,pin_hash) values ('sample.user',$1,$2,$3,$4)`,
    [user, email, credentials.salt, credentials.hash]);
    await assert.rejects(() => db.query(`insert into public.ground_breakers_login_names
      (username,user_id,internal_email,pin_salt,pin_hash) values ('INVALID USER',$1,$2,$3,$4)`,
    [user, email, credentials.salt, credentials.hash]));
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await assert.rejects(() => db.query("select * from public.ground_breakers_login_names"));
      await assert.rejects(() => db.query("select * from public.ground_breakers_login_identity('sample.user')"));
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    const mapped = (await db.query("select * from public.ground_breakers_login_identity('sample.user')")).rows;
    assert.equal(mapped.length, 1);
    assert.equal(mapped[0].pin_salt, credentials.salt);
    assert.equal(mapped[0].pin_hash, credentials.hash);
    await db.exec("reset role");
    await db.query("update public.ground_breakers_staff_access set active = false where user_id = $1", [user]);
    await db.exec("set role service_role");
    assert.equal((await db.query("select * from public.ground_breakers_login_identity('sample.user')")).rows.length, 0);
  } finally { await db.close(); }
});

test("host refuses enabled login without an explicit trusted sign-in limiter", () => {
  const options = { enabled: true, loginEnabled: true, projectUrl: "https://example.supabase.co", anonKey: "x",
    serviceKey: "x", turnstileSecret: "x", turnstileHostname: "example.invalid", createClient: () => ({}),
    gateway: { authorizeIncoming: async () => true, reserveAttempt: async () => true } };
  assert.throws(() => createGroundBreakersHost(options), /protected access is not configured/);
});

test("the optional account budget blocks or fails closed before PIN verification", async () => {
  let calls = 0;
  const login = { enabled: true, reserveAttempt: async () => true,
    reserveAccountAttempt: async name => { assert.equal(name, "sample.user"); return false; },
    signIn: async () => { calls++; return null; } };
  assert.equal((await handleGroundRoute(post(), { enabled: true, login })).status, 429);
  login.reserveAccountAttempt = async () => { throw new Error("unavailable"); };
  assert.equal((await handleGroundRoute(post(), { enabled: true, login })).status, 503);
  assert.equal(calls, 0);
});

test("shared sign-in budget applies to unknown names and resets without exposing its tables", async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role;");
    await db.exec(await readFile(new URL("../supabase/ground_breakers_login_budget_preparation.sql", import.meta.url), "utf8"));
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await assert.rejects(() => db.query("select public.ground_breakers_login_reserve_budget('unknown')"));
      await assert.rejects(() => db.query("select * from public.ground_breakers_login_name_budget"));
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    for (let i = 0; i < 5; i++) {
      assert.equal((await db.query("select public.ground_breakers_login_reserve_budget('unknown') as ok")).rows[0].ok, true);
    }
    assert.equal((await db.query("select public.ground_breakers_login_reserve_budget('unknown') as ok")).rows[0].ok, false);
    assert.equal((await db.query("select public.ground_breakers_login_reserve_budget('other') as ok")).rows[0].ok, true);
    const parallel = await Promise.all(Array.from({ length: 10 }, () =>
      db.query("select public.ground_breakers_login_reserve_budget('parallel') as ok")));
    assert.equal(parallel.filter(result => result.rows[0].ok).length, 5);
    await db.exec("reset role");
    await db.exec("update public.ground_breakers_login_name_budget set window_started_at = clock_timestamp() - interval '16 minutes'");
    await db.exec("set role service_role");
    assert.equal((await db.query("select public.ground_breakers_login_reserve_budget('unknown') as ok")).rows[0].ok, true);
    await db.exec("reset role");
    await db.exec("update public.ground_breakers_login_global_budget set attempts = 120");
    await db.exec("set role service_role");
    assert.equal((await db.query("select public.ground_breakers_login_reserve_budget('new.name') as ok")).rows[0].ok, false);
    await db.exec("reset role");
    await db.exec("update public.ground_breakers_login_global_budget set window_started_at = clock_timestamp() - interval '2 minutes'");
    await db.exec("set role service_role");
    assert.equal((await db.query("select public.ground_breakers_login_reserve_budget('new.name') as ok")).rows[0].ok, true);
  } finally { await db.close(); }
});
