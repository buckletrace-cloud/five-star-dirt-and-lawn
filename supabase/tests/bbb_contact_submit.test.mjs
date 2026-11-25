import { test } from "node:test";
import assert from "node:assert/strict";
import { handleContact } from "../functions/bbb-contact-submit/handler.ts";

const message = {
  company_name: "Example Company", name: "Sample Person", phone: "(000) 555-0100",
  email: "sample@example.invalid", subject: "Example", body: "A fictional message.",
};
const settings = {
  enabled: "true", turnstileSecret: "test-secret", turnstileHostname: "example.invalid",
  supabaseUrl: "https://example.invalid", serviceKey: "test-server-key",
};
function request(payload = { message, captcha_response: "test-response" }) {
  return new Request("https://example.invalid", {
    method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload),
  });
}
function dependencies() {
  const saved = [];
  const calls = [];
  return {
    saved, calls, settings: { ...settings },
    verifyFetch: async (url, options) => {
      calls.push({ url, options });
      return Response.json({ success: true, hostname: "example.invalid", action: "bbb-contact" });
    },
    reserveAttempt: async () => true,
    insert: async entry => { saved.push(entry); return true; },
  };
}

test("valid verification precedes a confirmed database insert", async () => {
  const deps = dependencies();
  const result = await handleContact(request(), deps);
  assert.equal(result.status, 200);
  assert.deepEqual(await result.json(), { submitted: true });
  assert.deepEqual(deps.saved, [message]);
  assert.equal(deps.calls[0].url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
  assert.deepEqual(JSON.parse(deps.calls[0].options.body), {
    response: "test-response", secret: settings.turnstileSecret,
  });
});

test("missing settings or disabled backend fail closed", async () => {
  for (const field of Object.keys(settings)) {
    const deps = dependencies();
    deps.settings[field] = "";
    assert.equal((await handleContact(request(), deps)).status, 503, field);
    assert.equal(deps.calls.length, 0);
    assert.equal(deps.saved.length, 0);
  }
});

test("exhausted or unavailable shared budget fails before verification or insert", async () => {
  for (const [reserveAttempt, expected] of [
    [async () => false, 429],
    [async () => { throw new Error("offline"); }, 503],
  ]) {
    const deps = dependencies();
    deps.reserveAttempt = reserveAttempt;
    assert.equal((await handleContact(request(), deps)).status, expected);
    assert.equal(deps.calls.length, 0);
    assert.equal(deps.saved.length, 0);
  }
});

test("invalid, expired, malformed, unavailable, or non-boolean verification cannot insert", async () => {
  for (const response of [
    Response.json({ success: false }),
    Response.json({ success: "true" }),
    Response.json({ success: false, "error-codes": ["timeout-or-duplicate"] }),
    Response.json({ success: true, hostname: "other.invalid", action: "bbb-contact" }),
    Response.json({ success: true, hostname: "example.invalid", action: "other-contact" }),
    Response.json({ success: true, hostname: "example.invalid" }),
    Response.json({}),
    new Response("not json"),
    new Response("unavailable", { status: 500 }),
  ]) {
    const deps = dependencies();
    deps.verifyFetch = async () => response;
    assert.notEqual((await handleContact(request(), deps)).status, 200);
    assert.equal(deps.saved.length, 0);
  }
  const deps = dependencies();
  deps.verifyFetch = async () => { throw new Error("offline"); };
  assert.equal((await handleContact(request(), deps)).status, 503);
  assert.equal(deps.saved.length, 0);
});

test("missing response and invalid contact inputs are rejected before verification", async () => {
  for (const payload of [
    { message, captcha_response: "" },
    { message, captcha_response: "x".repeat(2049) },
    { message: { ...message, company_name: "  " }, captcha_response: "x" },
    { message: { ...message, phone: "0005550100" }, captcha_response: "x" },
    { message: { ...message, email: "invalid" }, captcha_response: "x" },
    { message: { ...message, body: Array(251).fill("word").join(" ") }, captcha_response: "x" },
    { message: { ...message, is_read: true }, captcha_response: "x" },
  ]) {
    const deps = dependencies();
    assert.equal((await handleContact(request(payload), deps)).status, 400);
    assert.equal(deps.calls.length, 0);
    assert.equal(deps.saved.length, 0);
  }
});

test("persistence failure does not report success", async () => {
  for (const insert of [async () => false, async () => { throw new Error("offline"); }]) {
    const deps = dependencies();
    deps.insert = insert;
    const result = await handleContact(request(), deps);
    assert.equal(result.status, 503);
    assert.equal((await result.json()).submitted, undefined);
  }
});

test("rejects oversized requests and non-JSON input", async () => {
  const deps = dependencies();
  assert.equal((await handleContact(request({ message, captcha_response: "x".repeat(70000) }), deps)).status, 400);
  assert.equal((await handleContact(new Request("https://example.invalid", { method: "POST", body: "{}" }), deps)).status, 415);
  assert.equal(deps.calls.length, 0);
});
