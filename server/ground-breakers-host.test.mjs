import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { createGroundBreakersHost } from "./ground-breakers-host.mjs";
import { createGroundHttpServer } from "./ground-breakers-routes.mjs";

function fixture() {
  const state = { allowed: true, limit: true, budget: true, private: true, now: 1_000_000, calls: [] };
  const createClient = () => ({
    storage: { getBucket: async () => ({ data: { public: !state.private } }),
      from: () => ({ remove: async () => ({}), upload: async () => ({}) }) },
    rpc: async name => {
      state.calls.push(name);
      if (name === "ground_breakers_cleanup_candidates") return { data: [] };
      if (name === "ground_breakers_contact_reserve_attempt") {
        if (state.budget === "error") return { error: "offline" };
        return { data: state.budget };
      }
      if (name === "ground_breakers_begin_attempt") return {};
      if (name === "ground_breakers_insert_request") return { data: "created" };
      throw new Error("Unexpected RPC");
    }
  });
  return { state, options: { enabled: true, projectUrl: "https://example.supabase.co", anonKey: "fictional",
    serviceKey: "fictional", pinPepper: "fictional-pin-pepper-that-is-more-than-32-characters",
    turnstileSecret: "fictional", turnstileHostname: "example.invalid", createClient,
    now: () => state.now, verifyFetch: async () => Response.json({ success: true, hostname: "example.invalid", action: "ground-breakers-contact" }),
    gateway: { authorizeIncoming: async () => state.allowed, reserveAttempt: async () => state.limit } } };
}

test("Ground Breakers host denies unconfigured gateways and fails closed on cleanup and limits", async () => {
  assert.throws(() => createGroundBreakersHost());
  const { state, options } = fixture();
  assert.throws(() => createGroundBreakersHost({ ...options, gateway: {} }));
  const bare = createGroundHttpServer({ enabled: true });
  await new Promise(resolve => bare.listen(0, "127.0.0.1", resolve));
  try { assert.equal((await fetch(`http://127.0.0.1:${bare.address().port}/inbox`)).status, 503); }
  finally { await new Promise(resolve => bare.close(resolve)); }

  const host = createGroundBreakersHost(options);
  state.private = false;
  await assert.rejects(() => host.start());
  state.private = true;
  const address = await host.start();
  const url = `http://127.0.0.1:${address.port}/contact`;
  const staffUrl = `http://127.0.0.1:${address.port}/staff/pids`;
  const post = () => {
    const body = new FormData();
    for (const [key, value] of Object.entries({ kind: "message", name: "Sample", phone: "Sample",
      email: "sample@example.invalid", body: "Sample", captcha: "sample",
      request_id: "10000000-0000-4000-8000-000000000001" })) body.append(key, value);
    return fetch(url, { method: "POST", body });
  };
  try {
    state.allowed = false;
    assert.equal((await post()).status, 403);
    assert.equal((await fetch(staffUrl)).status, 403);
    assert.equal(state.calls.includes("ground_breakers_contact_reserve_attempt"), false);
    state.allowed = true; state.limit = false;
    assert.equal((await fetch(staffUrl, { headers: { authorization: "Bearer fictional" } })).status, 503);
    assert.equal((await post()).status, 429);
    state.limit = true; state.budget = false;
    assert.equal((await post()).status, 429);
    state.budget = "error";
    assert.equal((await post()).status, 503);
    state.budget = true;
    assert.equal((await post()).status, 200);
    state.now += 16 * 60 * 1000;
    assert.equal((await post()).status, 503);
    assert.equal(await host.sweep(), true);
    assert.equal((await post()).status, 200);
    state.private = false;
    await assert.rejects(() => host.sweep());
    assert.equal((await post()).status, 503);
  } finally { await host.stop(); }
});

test("staff-only host does not need Turnstile or a photo bucket but keeps contact disabled", async () => {
  const { state, options } = fixture();
  const user = "10000000-0000-4000-8000-000000000001";
  options.contactEnabled = false;
  options.staffEnabled = true;
  delete options.turnstileSecret;
  delete options.turnstileHostname;
  delete options.gateway.reserveAttempt;
  options.createClient = () => ({
    auth: { getUser: async token => token === "fictional" ? { data: { user: { id: user } } } : { error: { status: 401 } } },
    rpc: async name => {
      state.calls.push(name);
      if (name === "ground_breakers_staff_role") return { data: "foreman" };
      throw new Error("Unexpected RPC");
    }
  });
  assert.throws(() => createGroundBreakersHost({ ...options, gateway: {} }));
  const host = createGroundBreakersHost(options);
  const address = await host.start(), base = `http://127.0.0.1:${address.port}`;
  try {
    assert.equal(host.cleanupReady(), false);
    await assert.rejects(() => host.sweep(), /disabled/);
    assert.equal((await fetch(`${base}/contact`, { method: "POST" })).status, 503);
    assert.equal((await fetch(`${base}/staff/me`)).status, 401);
    assert.equal((await fetch(`${base}/staff/me`, { headers: { authorization: "Bearer invalid" } })).status, 403);
    const result = await fetch(`${base}/staff/me`, { headers: { authorization: "Bearer fictional" } });
    assert.deepEqual(await result.json(), { id: user, role: "foreman" });
    assert.deepEqual(state.calls, ["ground_breakers_staff_role"]);
    state.allowed = false;
    assert.equal((await fetch(`${base}/staff/me`, { headers: { authorization: "Bearer fictional" } })).status, 403);
    assert.equal((await fetch(`${base}/contact`, { method: "POST" })).status, 403);
  } finally { await host.stop(); }
  const protectedOptions = { ...options, gateway: { ...options.gateway, reserveAttempt: async () => true } };
  assert.throws(() => createGroundBreakersHost({ ...protectedOptions, contactEnabled: true }), /submission is not configured/);
  delete protectedOptions.contactEnabled;
  assert.throws(() => createGroundBreakersHost(protectedOptions), /submission is not configured/);
  assert.throws(() => createGroundBreakersHost({ ...options, loginEnabled: true }), /protected access is not configured/);
});

test("explicit CAPTCHA-free Ground Breakers mode accepts fictional submissions without Turnstile", async () => {
  const { state, options } = fixture();
  options.captchaMode = "none";
  delete options.turnstileSecret;
  delete options.turnstileHostname;
  options.verifyFetch = async () => { throw new Error("Provider must not be called."); };
  const host = createGroundBreakersHost(options), address = await host.start();
  const url = `http://127.0.0.1:${address.port}/contact`;
  const send = async name => {
    const body = new FormData();
    for (const [key, value] of Object.entries({ kind: "message", name, phone: "Sample",
      email: "sample@example.invalid", body: "Fictional",
      request_id: "10000000-0000-4000-8000-000000000001" })) body.append(key, value);
    return fetch(url, { method: "POST", body });
  };
  try {
    assert.equal((await send(" ")).status, 400);
    assert.equal((await send("Sample")).status, 200);
    state.limit = false;
    assert.equal((await send("Sample")).status, 429);
  } finally { await host.stop(); }
  assert.throws(() => createGroundBreakersHost({ ...options, captchaMode: "invalid" }), /submission is not configured/);
});

test("Ground Breakers shared attempt budget is service-only and resets after its window", async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role;");
    await db.exec(await readFile(new URL("../supabase/ground_breakers_contact_budget_preparation.sql", import.meta.url), "utf8"));
    await db.exec("set role service_role");
    const attempts = (await db.query("select public.ground_breakers_contact_reserve_attempt() as allowed from generate_series(1,121)")).rows;
    assert.equal(attempts.filter(row => row.allowed).length, 120);
    assert.equal(attempts[120].allowed, false);
    await db.exec("reset role");
    await db.exec("update public.ground_breakers_contact_attempt_budget set window_started_at = clock_timestamp() - interval '11 minutes'");
    await db.exec("set role service_role");
    assert.equal((await db.query("select public.ground_breakers_contact_reserve_attempt() as allowed")).rows[0].allowed, true);
    await db.exec("reset role");
    for (const role of ["anon", "authenticated"]) {
      await db.exec(`set role ${role}`);
      await assert.rejects(() => db.query("select public.ground_breakers_contact_reserve_attempt()"));
      await assert.rejects(() => db.query("select * from public.ground_breakers_contact_attempt_budget"));
      await db.exec("reset role");
    }
  } finally { await db.close(); }
});

test("opt-in username route requires both the gateway and its dedicated limiter", async () => {
  const { hashGroundPin } = await import("./ground-breakers-login.mjs");
  const { state, options } = fixture();
  const original = options.createClient;
  const user = "10000000-0000-4000-8000-000000000001";
  options.anonKey = "fictional-anon";
  options.staffEnabled = options.loginEnabled = true;
  let loginAllowed = false, logins = 0;
  const credentials = await hashGroundPin("1234", options.pinPepper, Buffer.alloc(16, 1));
  options.gateway.reserveSignInAttempt = async () => loginAllowed;
  options.createClient = (url, key, settings) => {
    if (key === options.anonKey) return { auth: {
      verifyOtp: async () => { logins++; return { data: { user: { id: user }, session: {
        access_token: "fictional-token", expires_at: 2000000000 } } }; }
    } };
    const client = original(url, key, settings), rpc = client.rpc;
    client.rpc = async (name, args) => name === "ground_breakers_login_identity"
      ? { data: [{ user_id: user, internal_email: "gb-20000000-0000-4000-8000-000000000001@ground-breakers.invalid",
        pin_salt: credentials.salt, pin_hash: credentials.hash }] }
      : rpc(name, args);
    client.auth = { admin: { generateLink: async () => ({ data: { properties: { hashed_token: "fictional-hash" } } }) } };
    return client;
  };
  const host = createGroundBreakersHost(options), address = await host.start();
  const send = () => fetch(`http://127.0.0.1:${address.port}/auth/sign-in`, { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "sample", pin: "1234" }) });
  try {
    state.allowed = false;
    assert.equal((await send()).status, 403);
    state.allowed = true;
    assert.equal((await send()).status, 429);
    assert.equal(logins, 0);
    loginAllowed = true;
    const result = await send();
    assert.equal(result.status, 200);
    assert.deepEqual(await result.json(), { access_token: "fictional-token", expires_at: 2000000000 });
    assert.equal(logins, 1);
  } finally { await host.stop(); }
});
