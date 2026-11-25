import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { handleGroundContact, handleFiveStarContact } from "./ground-breakers-contact-handler.mjs";

const requestId = "9a4184e1-9ae0-441e-a9a8-000000000001";
const text = { kind: "quote", name: "Sample Person", phone: "Sample phone", email: "sample@example.invalid",
  address: "Sample address", body: "A fictional request.", captcha: "sample", request_id: requestId };
function makeRequest(fields = text, photos = []) {
  const form = new FormData();
  for (const [key, value] of Object.entries(fields)) form.append(key, value);
  for (const photo of photos) form.append("photo", photo);
  return new Request("https://example.invalid/", { method: "POST", body: form });
}
function deps() {
  const rows = new Map(), calls = [];
  return {
    enabled: true, rows, calls,
    reserveAttempt: async () => { calls.push("limit"); return true; },
    verifyCaptcha: async () => { calls.push("captcha"); return true; },
    insertAtomic: async record => {
      calls.push("insert");
      const current = rows.get(record.requestId);
      if (current) return current.fingerprint === record.fingerprint ? "duplicate" : "conflict";
      rows.set(record.requestId, record);
      return "created";
    }
  };
}
async function image(type = "png") {
  const bytes = await sharp({ create: { width: 3, height: 3, channels: 3, background: "#123456" } })
    .toFormat(type).toBuffer();
  return new File([bytes], "fictional.png", { type: `image/${type === "jpeg" ? "jpeg" : type}` });
}

test("disabled or missing dependencies fail closed; limit precedes all work", async () => {
  assert.equal((await handleGroundContact(makeRequest())).status, 503);
  for (const key of ["enabled", "reserveAttempt", "verifyCaptcha", "insertAtomic"]) {
    const d = deps(); delete d[key];
    assert.equal((await handleGroundContact(makeRequest(), d)).status, 503);
    assert.deepEqual(d.calls, []);
  }
  const d = deps();
  d.reserveAttempt = async () => false;
  assert.equal((await handleGroundContact(makeRequest(), d)).status, 429);
  assert.equal(d.rows.size, 0);
});

test("verification, validation and storage failures never report success", async () => {
  for (const result of [false, "true", null]) {
    const d = deps(); d.verifyCaptcha = async () => result;
    assert.equal((await handleGroundContact(makeRequest(), d)).status, 403);
    assert.equal(d.rows.size, 0);
  }
  const unavailable = deps(); unavailable.verifyCaptcha = async () => { throw new Error("offline"); };
  assert.equal((await handleGroundContact(makeRequest(), unavailable)).status, 503);
  const failure = deps(); failure.insertAtomic = async () => { throw new Error("offline"); };
  assert.equal((await handleGroundContact(makeRequest(), failure)).status, 503);
  for (const bad of [{ ...text, name: " " }, { ...text, is_read: "true" }, { ...text, request_id: "bad" }]) {
    const d = deps();
    assert.equal((await handleGroundContact(makeRequest(bad), d)).status, 400);
    assert.equal(d.rows.size, 0);
  }
  const d = deps();
  assert.equal((await handleGroundContact(new Request("https://example.invalid/", { method: "POST", body: "x" }), d)).status, 415);
  assert.equal(d.rows.size, 0);
});

test("explicit CAPTCHA-free submissions preserve validation, limits and idempotency for both portals", async () => {
  const { captcha, ...fields } = text;
  const photo = await image();
  for (const [handler, limit] of [[handleGroundContact, 5], [handleFiveStarContact, 3]]) {
    const d = deps(); d.captchaMode = "none"; delete d.verifyCaptcha;
    assert.equal((await handler(makeRequest(fields, Array(limit).fill(photo)), d)).status, 200);
    assert.deepEqual(d.calls, ["limit", "insert"]);
    assert.equal((await handler(makeRequest(fields, Array(limit).fill(photo)), d)).status, 200);
    assert.equal(d.rows.size, 1);
    assert.equal((await handler(makeRequest(text), d)).status, 400);
    assert.equal((await handler(makeRequest({ ...fields, name: " " }), d)).status, 400);
    assert.equal((await handler(makeRequest(fields, Array(limit + 1).fill(photo)), d)).status, 400);
    assert.equal((await handler(makeRequest(fields, [new File(["bad"], "bad.png", { type: "image/png" })]), d)).status, 400);
    d.captchaMode = "invalid";
    assert.equal((await handler(makeRequest(fields), d)).status, 503);
  }
});

test("valid photo types decode and save atomically; retries preserve idempotency", async () => {
  const d = deps();
  const photos = [await image("png"), await image("jpeg"), await image("webp")];
  assert.equal((await handleGroundContact(makeRequest(text, photos), d)).status, 200);
  assert.deepEqual(d.calls, ["limit", "captcha", "insert"]);
  const saved = d.rows.get(requestId);
  assert.equal(saved.photos.length, 3);
  assert.deepEqual(saved.photos.map(p => p.type), ["image/png", "image/jpeg", "image/webp"]);
  assert.equal(saved.photos.some(p => JSON.stringify(p).includes("fictional.png")), false);
  assert.equal((await handleGroundContact(makeRequest(text, photos), d)).status, 200);
  assert.equal(d.rows.size, 1);
  assert.equal((await handleGroundContact(makeRequest({ ...text, body: "Different fictional request." }, photos), d)).status, 409);
  assert.equal(d.rows.size, 1);
});

test("accepts five photos and rejects oversized requests and duplicate form fields", async () => {
  const png = await image(), d = deps();
  assert.equal((await handleGroundContact(makeRequest(text, Array(5).fill(png)), d)).status, 200);
  assert.equal(d.rows.get(requestId).photos.length, 5);
  const form = new FormData();
  for (const [key, value] of Object.entries(text)) form.append(key, value);
  form.append("name", "Another name");
  assert.equal((await handleGroundContact(new Request("https://example.invalid/", { method: "POST", body: form }), deps())).status, 400);
  const oversized = new Request("https://example.invalid/", { method: "POST",
    headers: { "content-type": "multipart/form-data; boundary=example", "content-length": "20000000" }, body: "fake" });
  assert.equal((await handleGroundContact(oversized, deps())).status, 400);
});

test("rejects invalid images, type mismatches, oversized and excessive photos", async () => {
  const png = await image();
  const bad = new File(["not an image"], "fake.png", { type: "image/png" });
  const mismatched = new File([await png.arrayBuffer()], "fake.jpg", { type: "image/jpeg" });
  const oversized = new File([new Uint8Array(2 * 1024 * 1024 + 1)], "big.png", { type: "image/png" });
  for (const photos of [[bad], [mismatched], [oversized], Array(6).fill(png), [png, bad]]) {
    const d = deps();
    assert.equal((await handleGroundContact(makeRequest(text, photos), d)).status, 400);
    assert.equal(d.rows.size, 0);
  }
  const d = deps();
  assert.equal((await handleGroundContact(makeRequest({ ...text, kind: "message", address: "" }, [png]), d)).status, 400);
  assert.equal(d.rows.size, 0);
});
