import { test } from "node:test";
import assert from "node:assert/strict";
import { createGroundHttpServer, handleGroundRoute } from "./ground-breakers-routes.mjs";
import { groundInboxDependencies } from "./ground-breakers-inbox-adapter.mjs";

const userId = "10000000-0000-4000-8000-000000000001";
const requestId = "20000000-0000-4000-8000-000000000001";
const req = (path, token = "sample", options = {}) => new Request(`https://example.invalid${path}`,
  { ...options, headers: { authorization: `Bearer ${token}`, ...options.headers } });
function dependencies(identity = { verified: true, company: "ground-breakers", id: userId, role: "foreman" }) {
  const calls = [];
  return {
    enabled: true, calls, verifyIdentity: async token => { calls.push(["auth", token]); return identity; },
    inbox: {
      list: async (token, kind) => { calls.push(["list", token, kind]); return { unread: 1, entries: [{
        id: requestId, name: "Sample", phone: "Sample", email: "sample@example.invalid", address: "", body: "Sample",
        created_at: "2020-01-01", is_read: false, photo_count: 1, object_key: "must-not-escape"
      }] }; },
      setRead: async (...args) => { calls.push(["read", ...args]); return true; },
      photo: async (...args) => { calls.push(["photo", ...args]); return { type: "image/png", bytes: new Uint8Array([1]) }; }
    }
  };
}
test("disabled, anonymous, wrong-company and wrong-role requests cannot access inbox", async () => {
  assert.equal((await handleGroundRoute(req("/inbox?kind=quote"))).status, 503);
  const d = dependencies();
  assert.equal((await handleGroundRoute(new Request("https://example.invalid/inbox?kind=quote"), d)).status, 401);
  for (const bad of [null, { verified: false, company: "ground-breakers", id: userId, role: "owner" },
    { verified: true, company: "dirtworks", id: userId, role: "owner" },
    ...["truck_driver", "operator", "laborer"].map(role => ({ verified: true, company: "ground-breakers", id: userId, role }))]) {
    const denied = dependencies(bad);
    for (const path of ["/inbox?kind=quote", `/inbox/${requestId}/photos/0`]) {
      assert.equal((await handleGroundRoute(req(path), denied)).status, 403);
    }
    assert.equal((await handleGroundRoute(req(`/inbox/${requestId}/read`, "sample", { method: "PATCH" }), denied)).status, 403);
    assert.equal(denied.calls.some(c => c[0] !== "auth"), false);
  }
});
test("owner, foreman and admin can read scoped inbox, mark read and retrieve a private photo", async () => {
  for (const role of ["owner", "foreman", "admin"]) {
    const d = dependencies({ verified: true, company: "ground-breakers", id: userId, role });
    for (const kind of ["message", "quote"]) {
      const list = await handleGroundRoute(req(`/inbox?kind=${kind}`), d);
      assert.equal(list.status, 200);
      const body = await list.json();
      assert.equal(body.unread, 1);
      assert.equal(JSON.stringify(body).includes("must-not-escape"), false);
    }
    const patch = JSON.stringify({ is_read: true });
    const result = await handleGroundRoute(req(`/inbox/${requestId}/read`, "sample", {
      method: "PATCH", headers: { "content-type": "application/json", "content-length": String(Buffer.byteLength(patch)) }, body: patch
    }), d);
    assert.equal(result.status, 200);
    const photo = await handleGroundRoute(req(`/inbox/${requestId}/photos/0`), d);
    assert.equal(photo.headers.get("cache-control"), "private, no-store");
    assert.equal(photo.headers.get("x-content-type-options"), "nosniff");
    assert.deepEqual([...new Uint8Array(await photo.arrayBuffer())], [1]);
    assert.equal((await handleGroundRoute(req(`/inbox/${requestId}/photos/5`), d)).status, 404);
  }
});
test("Supabase identity uses verified user and scoped membership, not caller claims", async () => {
  const opts = { enabled: true, projectUrl: "https://example.supabase.co", anonKey: "sample",
    serviceKey: "sample", privateBucket: "private-photos" };
  assert.equal(groundInboxDependencies(opts).enabled, false);
  for (const role of ["foreman", "owner", "admin", "truck_driver", "operator", "laborer"]) {
    const adapter = groundInboxDependencies({ ...opts, createClient: () => ({
      auth: { getUser: async () => ({ data: { user: { id: userId } } }) },
      rpc: async () => ({ data: [{ user_id: userId, role }] })
    }) });
    const identity = await adapter.verifyIdentity("sample-token");
    assert.equal(identity?.role || null, ["owner", "foreman", "admin"].includes(role) ? role : null);
  }
  const adapter = groundInboxDependencies({ ...opts, createClient: () => ({
    auth: { getUser: async () => ({ data: { user: { id: userId } } }) },
    rpc: async () => ({ data: [{ user_id: requestId, role: "owner" }] })
  }) });
  assert.equal(await adapter.verifyIdentity("sample-token"), null);
});
test("HTTP listener is disabled unless explicitly supplied configured dependencies", async () => {
  const server = createGroundHttpServer();
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    const result = await fetch(`http://127.0.0.1:${server.address().port}/inbox?kind=quote`);
    assert.equal(result.status, 503);
  } finally { await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
});
