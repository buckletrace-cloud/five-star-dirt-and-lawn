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

test("public Contact Us / Get Quote: on when enabled, rate limited, photos stored privately, Turnstile only with keys", async () => {
  const { default: sharp } = await import("sharp");
  const jpeg = await sharp({ create: { width: 40, height: 30, channels: 3, background: "#c8641e" } }).jpeg().toBuffer();
  const calls = [], uploads = [];
  const fakeClient = () => ({
    rpc: async (name, args) => {
      calls.push([name, args]);
      if (name === "ground_breakers_cleanup_is_fresh") return { data: true };
      if (name === "ground_breakers_begin_attempt") return { data: null };
      if (name === "ground_breakers_insert_request") return { data: "created" };
      return { data: null };
    },
    storage: {
      getBucket: async () => ({ data: { public: false } }),
      from: () => ({ upload: async (key, bytes, options) => { uploads.push([key, bytes.length, options.contentType]); return {}; },
        remove: async () => ({}) })
    }
  });
  const env = { GB_RELEASE_APPROVED: "true", GB_CONTACT_ENABLED: "true", GB_SUPABASE_URL: "https://test.supabase.co",
    GB_SUPABASE_ANON_KEY: "fictional-public", GB_SERVICE_ROLE_KEY: "fictional-private", GB_GATEWAY_ORIGIN: "https://gb-test.example" };
  let allowed = true;
  const gateway = { authorizeIncoming: async () => true, reserveContactAttempt: async () => allowed };
  const quote = () => {
    const form = new FormData();
    for (const [key, value] of Object.entries({ kind: "quote", name: "Jordan Sample", phone: "417-555-0150",
      email: "jordan@example.invalid", address: "45 Fiction Rd", body: "Need a building pad.",
      request_id: crypto.randomUUID() })) form.append(key, value);
    form.append("photo", new File([jpeg], "pad.jpg", { type: "image/jpeg" }));
    return form;
  };
  const send = async (form, options = {}) => {
    const request = new Request("https://x.invalid/", { method: "POST", body: form });
    const body = Buffer.from(await request.arrayBuffer());
    return handleGroundNetlifyEvent({ httpMethod: "POST", path: "/api/ground-breakers/contact",
      headers: { "content-type": request.headers.get("content-type") }, body: body.toString("base64"), isBase64Encoded: true },
      { env, gateway, clientFactory: fakeClient, ...options });
  };
  const sent = await send(quote());
  assert.equal(sent.statusCode, 200, sent.body);
  assert.deepEqual(JSON.parse(sent.body), { submitted: true });
  const insert = calls.find(([name]) => name === "ground_breakers_insert_request")[1];
  assert.equal(insert.p_text.kind, "quote");
  assert.equal(insert.p_photos.length, 1);
  assert.equal(uploads.length, 1);
  assert.match(uploads[0][0], /^ground-breakers\/[0-9a-f-]{36}\/0$/);
  allowed = false;
  assert.equal((await send(quote())).statusCode, 429);
  allowed = true;
  assert.equal((await send(quote(), { env: { ...env, GB_CONTACT_ENABLED: "false" } })).statusCode, 503);
  // Requests over the photo budget are refused before reaching the form handler.
  const huge = await handleGroundNetlifyEvent({ httpMethod: "POST", path: "/api/ground-breakers/contact",
    headers: { "content-type": "multipart/form-data; boundary=x" }, body: Buffer.alloc(4718593).toString("base64"), isBase64Encoded: true },
    { env, gateway, clientFactory: fakeClient });
  assert.equal(huge.statusCode, 413);

  // Browser settings: forms on without a check; Turnstile appears only when both keys exist; the secret never reaches the browser.
  const browserEnv = { GB_RELEASE_APPROVED: "true", GB_GATEWAY_ENABLED: "true", GB_SUPABASE_URL: "https://test.supabase.co",
    GB_SUPABASE_ANON_KEY: "sb_publishable_fictional", GB_SERVICE_ROLE_KEY: "fictional-private",
    GB_PIN_PEPPER: "fictional-private-pin-pepper-at-least-32", GB_GATEWAY_SECRET: "fictional-gateway-secret-at-least-32-chars",
    GB_GATEWAY_ORIGIN: "https://gb-test.example", GB_TIME_ZONE: "America/Chicago", GB_CONTACT_ENABLED: "true" };
  const read = source => { const window = {}; runInNewContext(source, { window }); return window.GROUND_BREAKERS_LIVE_CONFIG; };
  const open = read(groundBreakersBrowserConfig(browserEnv));
  assert.equal(open.submit, true);
  assert.equal(open.captchaMode, "none");
  const checked = groundBreakersBrowserConfig({ ...browserEnv, GB_TURNSTILE_SITE_KEY: "0x-site", GB_TURNSTILE_SECRET: "0x-secret-value" });
  assert.equal(read(checked).captchaMode, "turnstile");
  assert.equal(read(checked).captchaSiteKey, "0x-site");
  assert.equal(checked.includes("0x-secret-value"), false);
  assert.equal(read(groundBreakersBrowserConfig({ ...browserEnv, GB_CONTACT_ENABLED: "false" })).submit, false);
});

test("contact limits: 5 per visitor per 10 minutes, shared cap, and cleanup heartbeat", async () => {
  const db = new PGlite();
  try {
    await db.exec("create role anon; create role authenticated; create role service_role;");
    for (const file of ["ground_breakers_contact_budget_preparation.sql", "ground_breakers_contact_limits_preparation.sql"]) {
      await db.exec(await readFile(new URL(`../supabase/${file}`, import.meta.url), "utf8"));
    }
    await db.exec("set role service_role");
    const visitor = "a".repeat(64), other = "b".repeat(64);
    const reserve = async who => (await db.query("select public.ground_breakers_contact_reserve_visitor($1) as ok", [who])).rows[0].ok;
    for (let i = 0; i < 5; i++) assert.equal(await reserve(visitor), true);
    assert.equal(await reserve(visitor), false);
    assert.equal(await reserve(other), true);
    assert.equal(await reserve("not-a-hash"), false);
    assert.equal((await db.query("select public.ground_breakers_contact_reserve_attempt() as ok")).rows[0].ok, true);
    assert.equal((await db.query("select public.ground_breakers_cleanup_is_fresh() as ok")).rows[0].ok, false);
    await db.query("select public.ground_breakers_cleanup_record_sweep()");
    assert.equal((await db.query("select public.ground_breakers_cleanup_is_fresh() as ok")).rows[0].ok, true);
    await db.exec("reset role; set role authenticated");
    await assert.rejects(() => db.query("select public.ground_breakers_contact_reserve_visitor($1)", [visitor]));
  } finally { await db.close(); }
});

test("an inbox that is switched off does not switch off sign-in or the rest of the service", async () => {
  const result = await handleGroundNetlifyEvent({ httpMethod: "POST", path: "/api/ground-breakers/auth/sign-in",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ username: "dee.driver", pin: "1234" }) }, {
    env: { GB_RELEASE_APPROVED: "true", GB_STAFF_ENABLED: "true", GB_LOGIN_ENABLED: "true", GB_SUPABASE_URL: "https://test.supabase.co",
      GB_SUPABASE_ANON_KEY: "fictional-public", GB_SERVICE_ROLE_KEY: "fictional-private",
      GB_PIN_PEPPER: "fictional-private-pin-pepper-at-least-32" },
    gateway: { authorizeIncoming: async () => true, reserveSignInAttempt: async () => false },
    clientFactory: () => ({ rpc: async () => ({ data: true }) })
  });
  assert.notEqual(JSON.parse(result.body).error, "Ground Breakers service is not configured.");
  assert.equal(result.statusCode, 429);
});
