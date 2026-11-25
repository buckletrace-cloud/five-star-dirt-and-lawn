import { test } from "node:test";
import assert from "node:assert/strict";
import { groundContactDependencies, fiveStarContactDependencies } from "./ground-breakers-contact-adapter.mjs";

const settings = {
  enabled: true, turnstileSecret: "fictional-key", turnstileHostname: "example.invalid",
  projectUrl: "https://example.supabase.co", serviceKey: "fictional-service-key",
  privateBucket: "fictional-photos", cleanupReady: async () => true, reserveAttempt: async () => true
};
test("adapter stays disabled without every trusted server dependency", () => {
  const options = { ...settings, createClient: () => ({}) };
  for (const key of Object.keys(options)) {
    const missing = { ...options }; delete missing[key];
    assert.equal(groundContactDependencies(missing).enabled, false, key);
  }
  assert.equal(groundContactDependencies({ ...options, projectUrl: "http://example.invalid" }).enabled, false);
});
test("adapter verifies challenge and invokes only the dedicated atomic RPC", async () => {
  const calls = [];
  const adapter = groundContactDependencies({
    ...settings,
    verifyFetch: async (url, options) => {
      calls.push({ url, options });
      return Response.json({ success: true, hostname: "example.invalid", action: "ground-breakers-contact" });
    },
    createClient: () => ({
      storage: { from: () => ({}) },
      rpc: async (name, args) => {
        calls.push({ name, args }); return { data: name === "ground_breakers_insert_request" ? "created" : null, error: null };
      }
    })
  });
  assert.equal(await adapter.verifyCaptcha("fictional-token"), true);
  assert.equal(calls[0].url, "https://challenges.cloudflare.com/turnstile/v0/siteverify");
  assert.deepEqual(JSON.parse(calls[0].options.body), { response: "fictional-token", secret: "fictional-key" });
  assert.equal(await adapter.insertAtomic({ requestId: "id", fingerprint: "hash", text: { kind: "message" }, photos: [] }), "created");
  assert.equal(calls[1].name, "ground_breakers_begin_attempt");
  assert.equal(calls[2].name, "ground_breakers_insert_request");
  assert.deepEqual(calls[2].args.p_photos, []);
});
test("Turnstile verification rejects mismatched hostname, action, expired or reused tokens", async () => {
  for (const [factory, action] of [[groundContactDependencies, "ground-breakers-contact"], [fiveStarContactDependencies, "five-star-contact"]]) {
    for (const result of [
      { success: false, "error-codes": ["timeout-or-duplicate"] },
      { success: true, hostname: "other.invalid", action },
      { success: true, hostname: "example.invalid", action: "other-contact" },
      { success: true, hostname: "example.invalid" },
    ]) {
      const adapter = factory({ ...settings, privateBucket: factory === fiveStarContactDependencies ? "Quote Photos" : settings.privateBucket,
        createClient: () => ({}), verifyFetch: async () => Response.json(result) });
      assert.equal(await adapter.verifyCaptcha("fictional-token"), false);
    }
  }
});
test("CAPTCHA-free adapter is restricted to the authorized Ground Breakers preview project", async () => {
  const preview = { ...settings, previewWithoutCaptcha: true,
    projectUrl: "https://zsnjuqipjzvfzidxokaw.supabase.co",
    createClient: () => ({}), verifyFetch: async () => { throw new Error("Should not call provider."); } };
  delete preview.turnstileSecret;
  delete preview.turnstileHostname;
  assert.equal(groundContactDependencies(preview).enabled, true);
  assert.equal(await groundContactDependencies(preview).verifyCaptcha("unverified-preview"), true);
  assert.equal(groundContactDependencies({ ...preview, projectUrl: "https://example.supabase.co" }).enabled, false);
  assert.equal(fiveStarContactDependencies({ ...preview, privateBucket: "Quote Photos" }).enabled, false);
  assert.equal(groundContactDependencies({ ...preview, previewWithoutCaptcha: false }).enabled, false);
});
test("verification and persistence failures never become successful results", async () => {
  const options = { ...settings, createClient: () => ({ storage: { from: () => ({}) }, rpc: async () => ({ data: null, error: { code: "error" } }) }),
    verifyFetch: async () => new Response(null, { status: 503 }) };
  const adapter = groundContactDependencies(options);
  await assert.rejects(() => adapter.verifyCaptcha("fictional-token"));
  await assert.rejects(() => adapter.insertAtomic({}));
  const badVerification = groundContactDependencies({ ...options, verifyFetch: async () => Response.json({ success: "true" }) });
  assert.equal(await badVerification.verifyCaptcha("fictional-token"), false);
});
