import { test } from "node:test";
import assert from "node:assert/strict";
import { validateGroundContactText } from "./ground-breakers-contact-text.mjs";

const message = {
  kind: "message", name: "Sample Person", phone: "Sample phone",
  email: "sample@example.invalid", body: "A fictional message."
};
const quote = { ...message, kind: "quote", address: "Sample address" };

test("valid fictional messages and quotes return only their text fields", () => {
  assert.deepEqual(validateGroundContactText(message), { ok: true, value: message });
  assert.deepEqual(validateGroundContactText(quote), { ok: true, value: quote });
  assert.deepEqual(validateGroundContactText({ ...message, name: " Sample Person ", address: "" }),
    { ok: true, value: message });
});

test("missing, malformed and unexpected fields are rejected", () => {
  for (const input of [
    null, [], {}, { ...message, kind: "other" }, { ...message, name: "  " },
    { ...message, phone: 123 }, { ...message, email: "not-an-email" },
    { ...message, body: "\n\t" }, { ...quote, address: "" },
    { ...message, address: "unexpected" }, { ...message, is_read: true },
    { ...quote, photos: [] }
  ]) assert.equal(validateGroundContactText(input).ok, false);
});

test("form text length and word limits are enforced at their boundaries", () => {
  for (const [field, max, base] of [
    ["name", 200, message], ["phone", 100, message], ["address", 500, quote],
    ["body", 10000, message]
  ]) {
    assert.equal(validateGroundContactText({ ...base, [field]: "x".repeat(max) }).ok, true, field);
    assert.equal(validateGroundContactText({ ...base, [field]: "x".repeat(max + 1) }).ok, false, field);
  }
  const email = `${"x".repeat(189)}@${"a".repeat(63)}.b`;
  assert.equal(email.length, 255);
  assert.equal(validateGroundContactText({ ...message, email }).ok, false);
  assert.equal(validateGroundContactText({ ...message, email: email.slice(1) }).ok, true);
  assert.equal(validateGroundContactText({ ...message, body: Array(250).fill("word").join(" \n") }).ok, true);
  assert.equal(validateGroundContactText({ ...message, body: Array(251).fill("word").join(" ") }).ok, false);
});

test("errors identify invalid fields without exposing submitted values", () => {
  const result = validateGroundContactText({ ...message, email: "fictional-secret" });
  assert.equal(result.ok, false);
  assert.match(result.errors.email, /valid email/i);
  assert.doesNotMatch(JSON.stringify(result.errors), /fictional-secret/);
});
