import { test } from "node:test";
import assert from "node:assert/strict";
import { createFiveStarPrivateHost } from "./five-star-private-host.mjs";
import { createFiveStarPrivateServer } from "./five-star-private-routes.mjs";

const requestId = "10000000-0000-4000-8000-000000000001";
function sampleForm() {
  const body = new FormData();
  for (const [key, value] of Object.entries({ kind: "message", name: "Sample", phone: "Sample",
    email: "sample@example.invalid", body: "Sample", captcha: "sample", request_id: requestId })) body.append(key, value);
  return body;
}
function fixture() {
  const state = { allowed: true, limit: true, budget: true, bucket: true, now: 1_000_000, calls: [] };
  const createClient = () => ({
    storage: { getBucket: async () => ({ data: { public: !state.bucket } }),
      from: () => ({ remove: async () => ({}), upload: async () => ({}) }) },
    rpc: async name => {
      state.calls.push(name);
      if (name === "five_star_quote_cleanup_candidates") return { data: [] };
      if (name === "five_star_contact_reserve_attempt") {
        if (state.budget === "error") return { error: "offline" };
        return { data: state.budget };
      }
      if (name === "five_star_quote_begin_attempt") return {};
      if (name === "five_star_quote_finalize") return { data: "created" };
      throw new Error("Unexpected RPC");
    }
  });
  const options = { enabled: true, projectUrl: "https://example.supabase.co", anonKey: "fictional",
    serviceKey: "fictional", turnstileSecret: "fictional", turnstileHostname: "example.invalid",
    createClient, now: () => state.now, verifyFetch: async () => Response.json({ success: true, hostname: "example.invalid", action: "five-star-contact" }),
    gateway: { authorizeIncoming: async () => state.allowed, reserveAttempt: async () => state.limit } };
  return { state, options };
}

test("host requires explicit configuration and a successful private cleanup before listening", async () => {
  assert.throws(() => createFiveStarPrivateHost());
  const { state, options } = fixture();
  assert.throws(() => createFiveStarPrivateHost({ ...options, gateway: {} }));
  const host = createFiveStarPrivateHost(options);
  state.bucket = false;
  await assert.rejects(() => host.start());
  assert.equal(host.cleanupReady(), false);
  await host.stop();
  const bare = createFiveStarPrivateServer({ enabled: true });
  await new Promise(resolve => bare.listen(0, "127.0.0.1", resolve));
  try { assert.equal((await fetch(`http://127.0.0.1:${bare.address().port}/contact`)).status, 503); }
  finally { await new Promise(resolve => bare.close(resolve)); }
});

test("host enforces gateway and shared limits and fails closed on stale cleanup", async () => {
  const { state, options } = fixture();
  const host = createFiveStarPrivateHost(options);
  const address = await host.start();
  const url = `http://127.0.0.1:${address.port}/contact`;
  const health = `http://127.0.0.1:${address.port}/cleanup-health`;
  const post = () => fetch(url, { method: "POST", body: sampleForm() });
  try {
    assert.equal(host.cleanupReady(), true);
    assert.equal((await fetch(health)).status, 200);
    state.allowed = false;
    assert.equal((await fetch(health)).status, 403);
    assert.equal((await post()).status, 403);
    assert.equal(state.calls.includes("five_star_contact_reserve_attempt"), false);
    state.allowed = true; state.limit = false;
    assert.equal((await post()).status, 429);
    assert.equal(state.calls.includes("five_star_contact_reserve_attempt"), false);
    state.limit = true; state.budget = false;
    assert.equal((await post()).status, 429);
    state.budget = "error";
    assert.equal((await post()).status, 503);
    state.budget = true;
    assert.equal((await post()).status, 200);
    state.now += 16 * 60 * 1000;
    assert.equal(host.cleanupReady(), false);
    assert.equal((await fetch(health)).status, 503);
    assert.equal((await post()).status, 503);
    assert.equal(await host.sweep(), true);
    assert.equal((await post()).status, 200);
    state.bucket = false;
    await assert.rejects(() => host.sweep());
    assert.equal(host.cleanupReady(), false);
    assert.equal((await post()).status, 503);
  } finally { await host.stop(); }
  assert.equal(host.cleanupReady(), false);
});

test("explicit CAPTCHA-free Five Star mode uses the same private submission route", async () => {
  const { state, options } = fixture();
  options.captchaMode = "none";
  delete options.turnstileSecret;
  delete options.turnstileHostname;
  options.verifyFetch = async () => { throw new Error("Provider must not be called."); };
  const host = createFiveStarPrivateHost(options), address = await host.start();
  const url = `http://127.0.0.1:${address.port}/contact`;
  try {
    const body = sampleForm(); body.delete("captcha");
    assert.equal((await fetch(url, { method: "POST", body })).status, 200);
    state.allowed = false;
    assert.equal((await fetch(url, { method: "POST", body: sampleForm() })).status, 403);
  } finally { await host.stop(); }
  assert.throws(() => createFiveStarPrivateHost({ ...options, captchaMode: "invalid" }), /submission is not configured/);
});
