import { test } from "node:test";
import assert from "node:assert/strict";
import { groundContactDependencies } from "./ground-breakers-contact-adapter.mjs";
import { reconcileGroundPhotos } from "./ground-breakers-photo-cleanup.mjs";

const settings = { enabled: true, turnstileSecret: "sample", turnstileHostname: "example.invalid",
  projectUrl: "https://example.supabase.co", serviceKey: "sample", privateBucket: "private-photos",
  cleanupReady: async () => true, reserveAttempt: async () => true };
const record = { requestId: "10000000-0000-4000-8000-000000000001", fingerprint: "a".repeat(64),
  text: { kind: "quote" }, photos: [{ type: "image/png", data: "AQ==" }, { type: "image/png", data: "AQ==" }] };
function stub({ failUpload = false, finish = "created", abandon = true, failRemove = false } = {}) {
  const calls = [];
  const client = {
    storage: {
      getBucket: async () => ({ data: { public: false } }),
      from: () => ({
        upload: async key => { calls.push(["upload", key]); return failUpload ? { error: "failed" } : {}; },
        remove: async keys => { calls.push(["remove", keys]); return failRemove ? { error: "failed" } : {}; }
      })
    },
    rpc: async (name, args) => {
      calls.push([name, args]);
      if (name === "ground_breakers_abandon_attempt") return { data: abandon };
      if (name === "ground_breakers_insert_request") {
        if (finish === "uncertain") throw new Error("connection lost");
        return { data: finish };
      }
      return { data: null };
    }
  };
  return { client, calls };
}
test("upload failure records cleanup before deleting; cleanup errors are not hidden", async () => {
  for (const failRemove of [false, true]) {
    const { client, calls } = stub({ failUpload: true, failRemove });
    const d = groundContactDependencies({ ...settings, createClient: () => client });
    await assert.rejects(() => d.insertAtomic(record));
    assert.deepEqual(calls.map(c => c[0]), ["ground_breakers_begin_attempt", "upload", "ground_breakers_abandon_attempt", "remove"]);
    assert.equal(calls[3][1].length, 2);
  }
  const { client, calls } = stub({ failUpload: true, abandon: false });
  await assert.rejects(() => groundContactDependencies({ ...settings, createClient: () => client }).insertAtomic(record));
  assert.equal(calls.some(c => c[0] === "remove"), false);
});
test("duplicate attempts are removed but uncertain commits are never deleted", async () => {
  for (const finish of ["duplicate", "conflict", "uncertain"]) {
    const { client, calls } = stub({ finish });
    const d = groundContactDependencies({ ...settings, createClient: () => client });
    if (finish === "uncertain") await assert.rejects(() => d.insertAtomic(record));
    else assert.equal(await d.insertAtomic(record), finish);
    assert.equal(calls.some(c => c[0] === "remove"), finish !== "uncertain");
  }
});
test("reconciliation claims abandoned attempts and repeats cleanup without deleting committed objects", async () => {
  const a = "20000000-0000-4000-8000-000000000001", b = "20000000-0000-4000-8000-000000000002";
  const removed = [], notes = [];
  const client = {
    storage: { getBucket: async () => ({ data: { public: false } }),
      from: () => ({ remove: async keys => { removed.push(keys); return {}; } }) },
    rpc: async (name, args) => {
      if (name === "ground_breakers_cleanup_candidates") return { data: [
        { id: a, photo_count: 2, state: "pending" }, { id: b, photo_count: 1, state: "pending" }
      ] };
      if (name === "ground_breakers_abandon_attempt") return { data: args.p_attempt === a };
      if (name === "ground_breakers_cleanup_completed") { notes.push(args.p_attempt); return {}; }
      throw new Error("Unexpected RPC");
    }
  };
  assert.equal(await reconcileGroundPhotos(client, "private-photos"), 1);
  assert.deepEqual(removed, [[`ground-breakers/${a}/0`, `ground-breakers/${a}/1`]]);
  assert.deepEqual(notes, [a]);
  assert.equal(await reconcileGroundPhotos(client, "private-photos"), 1);
  assert.equal(removed.length, 2);
});
