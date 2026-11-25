import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { handleGroundRoute } from "./ground-breakers-routes.mjs";
import { groundLoginDependencies } from "./ground-breakers-login.mjs";
import { createGroundBreakersHost } from "./ground-breakers-host.mjs";

const user = "10000000-0000-4000-8000-000000000001";
const email = "gb-20000000-0000-4000-8000-000000000001@ground-breakers.invalid";
const post = (body = { username: " Sample.User ", password: "fictional-password" }) => {
  const json = JSON.stringify(body);
  return new Request("https://example.invalid/auth/sign-in", { method: "POST",
    headers: { "content-type": "application/json", "content-length": String(Buffer.byteLength(json)) }, body: json });
};

test("sign-in fails closed and never exposes identity or provider session fields", async () => {
  assert.equal((await handleGroundRoute(post(), { enabled: true })).status, 503);
  let attempts = 0, calls = 0;
  const login = { enabled: true, reserveAttempt: async () => { attempts++; return true; },
    signIn: async (name, password) => {
      calls++; assert.equal(name, "sample.user"); assert.equal(password, "fictional-password");
      return { accessToken: "fictional-token", expiresAt: 2000000000, mustChangePassword: true, internalEmail: email, refreshToken: "private" };
    } };
  const deps = { enabled: true, login };
  const response = await handleGroundRoute(post(), deps);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { must_change_password: true });
  assert.equal(response.headers.get("cache-control"), "no-store");
  login.signIn = async () => ({ accessToken: "fictional-token", expiresAt: 2000000000, mustChangePassword: false });
  assert.deepEqual(await (await handleGroundRoute(post(), deps)).json(),
    { access_token: "fictional-token", expires_at: 2000000000, must_change_password: false });
  assert.equal((await handleGroundRoute(post({ username: "bad space", password: "x" }), deps)).status, 400);
  assert.equal((await handleGroundRoute(post({ username: "sample", password: "x", extra: true }), deps)).status, 400);
  assert.equal(attempts, 4); assert.equal(calls, 1);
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

test("provider adapter verifies user identity and treats absent or suspended names as invalid", async () => {
  let rows = [{ user_id: user, internal_email: email, must_change_password: true }], sent, verified = user, error = null;
  const options = { enabled: true, projectUrl: "https://example.supabase.co", anonKey: "fictional",
    serviceKey: "fictional-service", reserveAttempt: async () => true,
    createClient: (_url, key) => key === "fictional-service"
      ? { rpc: async () => ({ data: rows }) }
      : { auth: {
        signInWithPassword: async credentials => { sent = credentials; return error ? { error } :
          { data: { session: { access_token: "fictional-token", expires_at: 2000000000 } } }; },
        getUser: async () => ({ data: { user: { id: verified } } })
      } } };
  assert.equal(groundLoginDependencies({ ...options, reserveAttempt: undefined }).enabled, false);
  const adapter = groundLoginDependencies(options);
  assert.deepEqual(await adapter.signIn("sample.user", "fictional"), { accessToken: "fictional-token", expiresAt: 2000000000, mustChangePassword: true });
  assert.equal(sent.email, email);
  verified = "10000000-0000-4000-8000-000000000002";
  await assert.rejects(() => adapter.signIn("sample.user", "fictional"));
  rows = [];
  assert.equal(await adapter.signIn("unknown", "fictional"), null);
  assert.equal(sent.email, "not-a-real-account@ground-breakers.invalid");
  rows = [{ user_id: user, internal_email: email, must_change_password: false }];
  error = { code: "invalid_credentials" };
  assert.equal(await adapter.signIn("sample.user", "bad"), null);
  error = { code: "over_request_rate_limit" };
  await assert.rejects(() => adapter.signIn("sample.user", "bad"));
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
    await db.query("insert into public.ground_breakers_staff_access (user_id,role,active) values ($1,'admin',true)", [user]);
    await db.query("insert into public.ground_breakers_login_names values ('sample.user',$1,$2)", [user, email]);
    await assert.rejects(() => db.query("insert into public.ground_breakers_login_names values ('INVALID USER',$1,$2)", [user, email]));
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await assert.rejects(() => db.query("select * from public.ground_breakers_login_names"));
      await assert.rejects(() => db.query("select * from public.ground_breakers_login_identity('sample.user')"));
      await db.exec("reset role");
    }
    await db.exec("set role service_role");
    const mapped = (await db.query("select * from public.ground_breakers_login_identity('sample.user')")).rows;
    assert.equal(mapped.length, 1);
    assert.equal(mapped[0].must_change_password, true);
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
