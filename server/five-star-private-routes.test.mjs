import { test } from "node:test";
import assert from "node:assert/strict";
import sharp from "sharp";
import { handleFiveStarPrivateRoute, fiveStarPhotoDependencies, createFiveStarPrivateServer } from "./five-star-private-routes.mjs";
import { fiveStarContactDependencies } from "./ground-breakers-contact-adapter.mjs";
import { reconcileFiveStarPhotos } from "./ground-breakers-photo-cleanup.mjs";

const id = "10000000-0000-4000-8000-000000000001";
function request(path, options = {}) { return new Request(`https://example.invalid${path}`, options); }
function form(files = []) {
  const body = new FormData();
  for (const [key, value] of Object.entries({ kind: "quote", name: "Sample", phone: "Sample",
    email: "sample@example.invalid", address: "Sample", body: "Sample", captcha: "sample", request_id: id })) body.append(key, value);
  for (const file of files) body.append("photo", file);
  return request("/contact", { method: "POST", body });
}
test("protected Five Star submissions fail closed and enforce three decoded images", async () => {
  const bytes = await sharp({ create: { width: 3, height: 3, channels: 3, background: "#123456" } }).png().toBuffer();
  const photo = new File([bytes], "fictional.png", { type: "image/png" });
  const calls = [];
  const contact = { enabled: true, reserveAttempt: async () => { calls.push("limit"); return true; },
    verifyCaptcha: async () => { calls.push("captcha"); return true; },
    insertAtomic: async record => { calls.push(record); return "created"; } };
  assert.equal((await handleFiveStarPrivateRoute(form([photo]), {})).status, 503);
  assert.equal((await handleFiveStarPrivateRoute(form([photo, photo, photo]), { enabled: true, contact })).status, 200);
  assert.equal(calls[2].photos.length, 3);
  assert.equal((await handleFiveStarPrivateRoute(form([photo, photo, photo, photo]), { enabled: true, contact })).status, 400);
  assert.equal((await handleFiveStarPrivateRoute(form([new File(["bad"], "x.png", { type: "image/png" })]),
    { enabled: true, contact })).status, 400);
  contact.verifyCaptcha = async () => false;
  assert.equal((await handleFiveStarPrivateRoute(form(), { enabled: true, contact })).status, 403);
  contact.reserveAttempt = async () => { throw new Error("offline"); };
  assert.equal((await handleFiveStarPrivateRoute(form(), { enabled: true, contact })).status, 503);
});
test("photo routes require verified identity and validate private results", async () => {
  const calls = [];
  const deps = { enabled: true, verifyIdentity: async token => token === "sample",
    photos: { list: async () => [0], get: async (...args) => { calls.push(args); return { type: "image/png", bytes: new Uint8Array([1]) }; } } };
  assert.equal((await handleFiveStarPrivateRoute(request(`/photos/${id}`), deps)).status, 401);
  assert.equal((await handleFiveStarPrivateRoute(request(`/photos/${id}`, { headers: { authorization: "Bearer other" } }), deps)).status, 403);
  const auth = { headers: { authorization: "Bearer sample" } };
  assert.deepEqual(await (await handleFiveStarPrivateRoute(request(`/photos/${id}`, auth), deps)).json(), { positions: [0] });
  const photo = await handleFiveStarPrivateRoute(request(`/photos/${id}/0`, auth), deps);
  assert.equal(photo.headers.get("cache-control"), "private, no-store");
  assert.deepEqual([...new Uint8Array(await photo.arrayBuffer())], [1]);
  assert.deepEqual(calls, [["sample", id, 0]]);
  assert.equal((await handleFiveStarPrivateRoute(request(`/photos/${id}/3`, auth), deps)).status, 404);
  const server = createFiveStarPrivateServer();
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try { assert.equal((await fetch(`http://127.0.0.1:${server.address().port}/photos/${id}`)).status, 503); }
  finally { await new Promise(resolve => server.close(resolve)); }
});
test("Five Star storage uses its existing private bucket and records cleanup before removal", async () => {
  const calls = [];
  const opts = { enabled: true, turnstileSecret: "sample", turnstileHostname: "example.invalid",
    projectUrl: "https://example.supabase.co", serviceKey: "sample", privateBucket: "Quote Photos",
    reserveAttempt: async () => true, cleanupReady: async () => true,
    createClient: () => ({ storage: { getBucket: async name => ({ data: { public: false, name } }),
      from: name => ({ upload: async key => { calls.push(["upload", name, key]); return { error: "failure" }; },
        remove: async keys => { calls.push(["remove", name, keys]); return {}; } }) },
      rpc: async (name, args) => { calls.push(["rpc", name, args]); return { data: name === "five_star_quote_abandon_attempt" }; } }) };
  assert.equal(fiveStarContactDependencies({ ...opts, privateBucket: "wrong" }).enabled, false);
  assert.equal(fiveStarPhotoDependencies({ ...opts, anonKey: "sample", privateBucket: "wrong" }).enabled, false);
  const adapter = fiveStarContactDependencies(opts);
  await assert.rejects(() => adapter.insertAtomic({ requestId: id, fingerprint: "a".repeat(64),
    text: { kind: "quote" }, photos: [{ type: "image/png", data: "YQ==" }] }));
  assert.deepEqual(calls.map(x => x[0] === "rpc" ? x[1] : x[0]),
    ["five_star_quote_begin_attempt", "upload", "five_star_quote_abandon_attempt", "remove"]);
  assert.match(calls[1][2], /^five-star\/[0-9a-f-]+\/0$/);
  assert.equal(calls[1][1], "Quote Photos");
  assert.throws(() => reconcileFiveStarPhotos({}, "wrong"));
});

test("photo adapter verifies authenticated admin and rechecks RLS before privileged downloads", async () => {
  const calls = [];
  let member = true, found = true, publicBucket = false;
  const opts = { enabled: true, projectUrl: "https://example.supabase.co", anonKey: "sample",
    serviceKey: "sample", privateBucket: "Quote Photos", createClient: (_url, key) => {
      if (key === "sample") return {
        auth: { getUser: async () => ({ data: { user: { id } } }) },
        from: table => ({
          select: () => ({ eq: () => table === "five_star_admins"
            ? { maybeSingle: async () => ({ data: member ? { user_id: id } : null }) }
            : { eq: () => ({ maybeSingle: async () => ({ data: found ? {
              object_key: "five-star/sample/0", mime_type: "image/png" } : null }) }) } })
        })
      };
      return { storage: { getBucket: async () => ({ data: { public: publicBucket } }),
        from: () => ({ download: async key => { calls.push(key); return { data: new Blob([new Uint8Array([1])]) }; } }) } };
    } };
  // Distinct fictional keys allow the fake to distinguish user and service clients.
  opts.serviceKey = "service-sample";
  const adapter = fiveStarPhotoDependencies(opts);
  assert.equal(await adapter.verifyIdentity("sample-token"), true);
  member = false;
  assert.equal(await adapter.verifyIdentity("sample-token"), false);
  member = true;
  found = false;
  assert.equal(await adapter.photos.get("sample-token", id, 0), null);
  assert.deepEqual(calls, []);
  found = true;
  publicBucket = true;
  await assert.rejects(() => adapter.photos.get("sample-token", id, 0));
  assert.deepEqual(calls, []);
  publicBucket = false;
  assert.deepEqual([...((await adapter.photos.get("sample-token", id, 0)).bytes)], [1]);
  assert.deepEqual(calls, ["five-star/sample/0"]);
});

test("uncertain finalization leaves objects for journal reconciliation", async () => {
  const calls = [];
  const adapter = fiveStarContactDependencies({
    enabled: true, turnstileSecret: "sample", turnstileHostname: "example.invalid", projectUrl: "https://example.supabase.co",
    serviceKey: "sample", privateBucket: "Quote Photos", reserveAttempt: async () => true, cleanupReady: async () => true,
    createClient: () => ({
      storage: { getBucket: async () => ({ data: { public: false } }), from: () => ({
        upload: async () => ({}), remove: async () => { calls.push("remove"); return {}; }
      }) },
      rpc: async name => {
        calls.push(name);
        if (name === "five_star_quote_finalize") throw new Error("uncertain");
        return {};
      }
    })
  });
  await assert.rejects(() => adapter.insertAtomic({ requestId: id, fingerprint: "a".repeat(64),
    text: { kind: "quote" }, photos: [{ type: "image/png", data: "YQ==" }] }));
  assert.deepEqual(calls, ["five_star_quote_begin_attempt", "five_star_quote_finalize"]);
});
