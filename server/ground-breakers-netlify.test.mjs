import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";
import { PGlite } from "@electric-sql/pglite";
import { handleGroundNetlifyEvent } from "./ground-breakers-netlify.mjs";
import { groundBreakersBrowserConfig } from "./ground-breakers-netlify-config.mjs";
import { groundGatewaySignature } from "./ground-breakers-gateway-signature.mjs";
import { createGroundNetlifyGateway } from "./ground-breakers-netlify-gateway.mjs";
import edgeGateway from "./netlify-edge/ground-breakers-gateway.mjs";

test("Netlify requests require an explicitly configured gateway", async () => {
  const event = { httpMethod: "GET", path: "/api/ground-breakers/staff/me" };
  assert.equal((await handleGroundNetlifyEvent(event)).statusCode, 503);
  assert.equal((await handleGroundNetlifyEvent(event, {
    gateway: { authorizeIncoming: async () => false }
  })).statusCode, 403);
  assert.equal((await handleGroundNetlifyEvent(event, {
    gateway: { authorizeIncoming: async () => { throw new Error("unavailable"); } }
  })).statusCode, 503);
});

test("Netlify adapter preserves repeated query values and keeps staff disabled without configuration", async () => {
  let url;
  const event = {
    httpMethod: "GET",
    path: "/.netlify/functions/ground-breakers/staff/archive",
    queryStringParameters: { kind: "material", archived: "true" },
    multiValueQueryStringParameters: { kind: ["material", "crew"] }
  };
  const result = await handleGroundNetlifyEvent(event, {
    env: {},
    gateway: { authorizeIncoming: async request => { url = new URL(request.url); return true; } }
  });
  assert.equal(url.pathname, "/staff/archive");
  assert.deepEqual(url.searchParams.getAll("kind"), ["material", "crew"]);
  assert.equal(url.searchParams.get("archived"), "true");
  assert.equal(result.statusCode, 503);
});

test("Netlify adapter derives content length from the decoded body", async () => {
  let length;
  await handleGroundNetlifyEvent({ httpMethod: "POST", path: "/api/ground-breakers/auth/sign-in",
    body: Buffer.from("é").toString("base64"), isBase64Encoded: true,
    headers: { "content-length": "99" } }, {
    env: {}, gateway: { authorizeIncoming: async request => { length = request.headers.get("content-length"); return true; } }
  });
  assert.equal(length, "2");
});

test("staff routes remain disabled until release approval", async () => {
  const result = await handleGroundNetlifyEvent({
    httpMethod: "GET", path: "/api/ground-breakers/staff/me",
    headers: { authorization: "Bearer fictional" }
  }, {
    env: { GB_STAFF_ENABLED: "true", GB_SUPABASE_URL: "https://test.supabase.co",
      GB_SUPABASE_ANON_KEY: "fictional-public", GB_SERVICE_ROLE_KEY: "fictional-private",
      GB_PIN_PEPPER: "fictional-private-pin-pepper-at-least-32" },
    gateway: { authorizeIncoming: async () => true }
  });
  assert.equal(result.statusCode, 503);
});

test("Netlify browser config fails closed without explicit release and complete server settings", () => {
  const script = groundBreakersBrowserConfig({
    GB_STAFF_ENABLED: "true",
    GB_LOGIN_ENABLED: "true",
    GB_OWNER_ACCESS_ENABLED: "true"
  });
  assert.match(script, /"ownerAccess":false/);
  assert.match(script, /"login":false/);
  assert.match(script, /"staff":false/);
});

test("approved browser config exposes only the public key and selected features", async () => {
  const env = {
    GB_RELEASE_APPROVED: "true", GB_GATEWAY_ENABLED: "true", GB_STAFF_ENABLED: "true",
    GB_LOGIN_ENABLED: "true", GB_OWNER_ACCESS_ENABLED: "true", GB_DRIVER_LINKING_ENABLED: "true",
    GB_GATEWAY_ORIGIN: "https://preview.example.invalid", GB_SUPABASE_URL: "https://test.supabase.co",
    GB_SUPABASE_ANON_KEY: "sb_publishable_fictional", GB_SERVICE_ROLE_KEY: "fictional-private-service-key",
    GB_PIN_PEPPER: "fictional-private-pin-pepper-at-least-32",
    GB_GATEWAY_SECRET: "fictional-private-gateway-secret-at-least-32", GB_TIME_ZONE: "America/Chicago"
  };
  const script = groundBreakersBrowserConfig(env);
  for (const flag of ["staff", "login", "ownerAccess", "driverLinking"]) assert.match(script, new RegExp(`"${flag}":true`));
  assert.match(script, /sb_publishable_fictional/);
  for (const secret of [env.GB_SERVICE_ROLE_KEY, env.GB_PIN_PEPPER, env.GB_GATEWAY_SECRET]) assert.doesNotMatch(script, new RegExp(secret));
  const unsafe = groundBreakersBrowserConfig({ ...env, GB_SUPABASE_ANON_KEY: env.GB_SERVICE_ROLE_KEY });
  assert.match(unsafe, /"staff":false/);
  assert.doesNotMatch(unsafe, /fictional-private-service-key/);
  const serviceJwt = `e30.${Buffer.from('{"role":"service_role"}').toString("base64url")}.signature`;
  assert.match(groundBreakersBrowserConfig({ ...env, GB_SUPABASE_ANON_KEY: serviceJwt }), /"staff":false/);
  const anonJwt = `e30.${Buffer.from('{"role":"anon"}').toString("base64url")}.signature`;
  assert.match(groundBreakersBrowserConfig({ ...env, GB_SUPABASE_ANON_KEY: anonJwt }), /"staff":true/);
  const window = {};
  runInNewContext(script, { window });
  const config = window.GROUND_BREAKERS_LIVE_CONFIG;
  await config.setSession("fictional-token", Math.floor(Date.now() / 1000) + 60);
  assert.equal(await config.getAccessToken(), "fictional-token");
  await config.clearSession();
  await assert.rejects(() => config.getAccessToken());
});

test("signed gateway rejects forged, altered, stale and replayed requests", async () => {
  const secret = "fictional-gateway-secret-long-enough-for-tests";
  const env = { GB_GATEWAY_ENABLED: "true", GB_GATEWAY_SECRET: secret,
    GB_SUPABASE_URL: "https://example.supabase.co", GB_SERVICE_ROLE_KEY: "fictional" };
  const nonces = new Set(), calls = [];
  const factory = () => ({ rpc: async (name, data) => {
    calls.push([name, data]);
    if (name.endsWith("_nonce")) {
      if (nonces.has(data.p_nonce)) return { data: false };
      nonces.add(data.p_nonce);
    }
    return { data: true };
  } });
  assert.equal(createGroundNetlifyGateway({}, factory), undefined);
  const ip = "192.0.2.7", now = String(Date.now()), nonce = "a".repeat(32);
  const makeRequest = (body, time = now, signature = "") => new Request("https://gateway.invalid/auth/sign-in", {
    method: "POST", body,
    headers: { "content-type": "application/json", "x-gb-gateway-ip": ip, "x-gb-gateway-time": time,
      "x-gb-gateway-nonce": nonce, "x-gb-gateway-signature": signature }
  });
  const signature = await groundGatewaySignature(secret, makeRequest('{"pin":"1234"}'), ip, now, nonce);
  assert.equal(await createGroundNetlifyGateway(env, factory).authorizeIncoming(makeRequest('{"pin":"9999"}', now, signature)), false);
  assert.equal(await createGroundNetlifyGateway(env, factory).authorizeIncoming(makeRequest('{"pin":"1234"}', String(Date.now() - 60000), signature)), false);
  const gateway = createGroundNetlifyGateway(env, factory);
  assert.equal(await gateway.authorizeIncoming(makeRequest('{"pin":"1234"}', now, signature)), true);
  assert.equal(await gateway.reserveSignInAttempt(), true);
  assert.match(calls.at(-1)[1].p_visitor, /^[0-9a-f]{64}$/);
  assert.notEqual(calls.at(-1)[1].p_visitor, ip);
  assert.equal(await createGroundNetlifyGateway(env, factory).authorizeIncoming(makeRequest('{"pin":"1234"}', now, signature)), false);
  await assert.rejects(() => createGroundNetlifyGateway(env, factory).reserveSignInAttempt());
  const failingGateway = createGroundNetlifyGateway(env, () => ({ rpc: async () => ({ error: { message: "offline" } }) }));
  await assert.rejects(() => failingGateway.authorizeIncoming(makeRequest('{"pin":"1234"}', now, signature)));
});

test("edge gateway replaces caller identity headers and signs the forwarded request", async () => {
  const originalDeno = globalThis.Deno, originalFetch = globalThis.fetch;
  const secret = "fictional-gateway-secret-long-enough-for-tests";
  const env = { GB_GATEWAY_ENABLED: "true", GB_GATEWAY_SECRET: secret, GB_GATEWAY_ORIGIN: "https://example.invalid" };
  let forwarded;
  try {
    globalThis.Deno = { env: { get: key => env[key] } };
    globalThis.fetch = async (url, init) => { forwarded = new Request(url, init); return new Response("ok"); };
    const request = new Request("https://example.invalid/api/ground-breakers/staff/me?x=1", {
      headers: { "x-gb-gateway-ip": "203.0.113.99", authorization: "Bearer example" }
    });
    assert.equal((await edgeGateway(request, { ip: "192.0.2.7" })).status, 200);
    assert.equal(new URL(forwarded.url).pathname, "/.netlify/functions/ground-breakers/staff/me");
    assert.equal(forwarded.headers.get("x-gb-gateway-ip"), "192.0.2.7");
    const normalized = new Request("https://gateway.invalid/staff/me?x=1", { headers: forwarded.headers });
    const expected = await groundGatewaySignature(secret, normalized, "192.0.2.7",
      forwarded.headers.get("x-gb-gateway-time"), forwarded.headers.get("x-gb-gateway-nonce"));
    assert.equal(forwarded.headers.get("x-gb-gateway-signature"), expected);
    assert.equal((await edgeGateway(new Request("https://wrong.invalid/api/ground-breakers/staff/me"), { ip: "192.0.2.7" })).status, 403);
    const large = new Request("https://example.invalid/api/ground-breakers/auth/sign-in", { method: "POST", body: "x".repeat(65537) });
    assert.equal((await edgeGateway(large, { ip: "192.0.2.7" })).status, 413);
  } finally { globalThis.Deno = originalDeno; globalThis.fetch = originalFetch; }
});

test("a forwarded edge request reaches the Netlify route only after gateway verification", async () => {
  const originalDeno = globalThis.Deno, originalFetch = globalThis.fetch;
  const secret = "fictional-gateway-secret-long-enough-for-tests";
  const env = { GB_GATEWAY_ENABLED: "true", GB_GATEWAY_SECRET: secret, GB_GATEWAY_ORIGIN: "https://example.invalid",
    GB_SUPABASE_URL: "https://example.supabase.co", GB_SERVICE_ROLE_KEY: "fictional" };
  let reservations = 0;
  const factory = () => ({ rpc: async () => { reservations++; return { data: true }; } });
  try {
    globalThis.Deno = { env: { get: key => env[key] } };
    globalThis.fetch = async (url, init) => {
      const request = new Request(url, init);
      const event = { httpMethod: request.method, rawUrl: request.url, headers: Object.fromEntries(request.headers),
        body: await request.text() };
      const result = await handleGroundNetlifyEvent(event, {
        env: {}, gateway: createGroundNetlifyGateway(env, factory)
      });
      return new Response(result.body, { status: result.statusCode });
    };
    const request = new Request("https://example.invalid/api/ground-breakers/auth/sign-in", {
      method: "POST", headers: { "content-type": "application/json" }, body: '{"username":"crew","pin":"1234"}'
    });
    assert.equal((await edgeGateway(request, { ip: "192.0.2.7" })).status, 503);
    assert.equal(reservations, 1);
    const direct = await handleGroundNetlifyEvent({ httpMethod: "GET", path: "/.netlify/functions/ground-breakers/staff/me" }, {
      env: {}, gateway: createGroundNetlifyGateway(env, factory)
    });
    assert.equal(direct.statusCode, 403);
    assert.equal(reservations, 1);
  } finally { globalThis.Deno = originalDeno; globalThis.fetch = originalFetch; }
});

test("gateway SQL limits visitors and consumes nonces once", async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role;");
    await db.exec(await readFile(new URL("../supabase/ground_breakers_gateway_preparation.sql", import.meta.url), "utf8"));
    await db.exec("set role anon");
    await assert.rejects(() => db.query("select public.ground_breakers_gateway_reserve_nonce($1)", ["a".repeat(32)]));
    await db.exec("reset role; set role service_role");
    const nonce = "a".repeat(32), visitor = "b".repeat(64);
    assert.equal((await db.query("select public.ground_breakers_gateway_reserve_nonce($1) as ok", [nonce])).rows[0].ok, true);
    assert.equal((await db.query("select public.ground_breakers_gateway_reserve_nonce($1) as ok", [nonce])).rows[0].ok, false);
    for (let i = 0; i < 20; i++) {
      assert.equal((await db.query("select public.ground_breakers_gateway_reserve_visitor($1) as ok", [visitor])).rows[0].ok, true);
    }
    assert.equal((await db.query("select public.ground_breakers_gateway_reserve_visitor($1) as ok", [visitor])).rows[0].ok, false);
    await db.exec("reset role");
    await db.exec("update public.ground_breakers_gateway_visitors set window_started_at = clock_timestamp() - interval '2 minutes'");
    await db.exec("set role service_role");
    assert.equal((await db.query("select public.ground_breakers_gateway_reserve_visitor($1) as ok", [visitor])).rows[0].ok, true);
  } finally { await db.close(); }
});
