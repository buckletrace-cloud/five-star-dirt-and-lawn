import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { handleLoadAccount } from "../functions/bbb-load-accounts/handler.ts";

const actor = "11111111-1111-4111-8111-111111111111";
const company = "22222222-2222-4222-8222-222222222222";
const crew = "33333333-3333-4333-8333-333333333333";
const user = "44444444-4444-4444-8444-444444444444";
const payload = { companyId: company, crewId: crew, role: "driver", username: "Driver-1", password: "example-password" };

test("dashboard test function matches the maintained account function", async () => {
  const generated = await readFile(new URL("./bbb_load_test_function.ts", import.meta.url), "utf8");
  const handler = await readFile(new URL("../functions/bbb-load-accounts/handler.ts", import.meta.url), "utf8");
  const entry = await readFile(new URL("../functions/bbb-load-accounts/index.ts", import.meta.url), "utf8");
  assert.equal(generated,
    '// Test project only. Generated from the production function source.\n' +
    'import { createClient } from "npm:@supabase/supabase-js@2";\n\n' +
    handler + "\n" + entry.split("\n").slice(2).join("\n"));
});

function request(body = payload, token = "test-token") {
  return new Request("https://example.invalid", {
    method: "POST",
    headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
}

function fixture() {
  const calls = [];
  const state = {
    identity: { data: { user: { id: actor } }, error: null },
    rows: {
      bbb_owners: null,
      bbb_load_members: { role: "admin", company_id: company },
      bbb_load_companies: { id: company },
      bbb_load_crew: { id: crew },
    },
    created: { data: { user: { id: user } }, error: null },
    saved: { error: null },
    deleted: { error: null },
  };
  const admin = {
    auth: {
      getUser: async token => { calls.push(["identity", token]); return state.identity; },
      admin: {
        createUser: async input => {
          calls.push(["create", input]);
          if (state.created instanceof Error) throw state.created;
          return state.created;
        },
        deleteUser: async id => {
          calls.push(["delete", id]);
          if (state.deleted instanceof Error) throw state.deleted;
          return state.deleted;
        },
      },
    },
    from(table) {
      const builder = {
        select() { return builder; },
        eq() { return builder; },
        is() { return builder; },
        async maybeSingle() { return { data: state.rows[table], error: null }; },
      };
      return builder;
    },
    async rpc(name, args) {
      calls.push(["rpc", name, args]);
      if (state.saved instanceof Error) throw state.saved;
      return state.saved;
    },
  };
  return { calls, state, deps: { url: "https://example.invalid", serviceKey: "test-key", createAdmin: () => admin } };
}

test("authorized driver creation verifies caller and provisions the created user", async () => {
  const { calls, deps } = fixture();
  const response = await handleLoadAccount(request(), deps);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { ok: true });
  assert.equal(calls[0][0], "identity");
  assert.equal(calls[1][1].email, "6472697665722d31@login.bbblog.invalid");
  assert.deepEqual(calls[2], ["rpc", "bbb_load_provision_member", {
    p_actor: actor, p_user: user, p_company: company, p_role: "driver", p_crew: crew,
  }]);
  assert.equal(calls.some(call => call[0] === "delete"), false);
});

test("unauthenticated or unauthorized requests cannot create users", async () => {
  for (const mutate of [
    ({ state }) => { state.identity = { data: { user: null }, error: new Error("invalid token") }; },
    ({ state }) => { state.rows.bbb_load_members = { role: "driver", company_id: company }; },
    ({ state }) => { state.rows.bbb_load_members = { role: "admin", company_id: crew }; },
    ({ state }) => { state.rows.bbb_load_companies = null; },
    ({ state }) => { state.rows.bbb_load_crew = null; },
  ]) {
    const f = fixture();
    mutate(f);
    assert.notEqual((await handleLoadAccount(request(), f.deps)).status, 200);
    assert.equal(f.calls.some(call => call[0] === "create"), false);
  }
  const f = fixture();
  assert.equal((await handleLoadAccount(request(payload, ""), f.deps)).status, 401);
  assert.equal(f.calls.length, 0);
});

test("only an owner may create an admin login", async () => {
  const body = { ...payload, role: "admin", crewId: "" };
  const denied = fixture();
  assert.equal((await handleLoadAccount(request(body), denied.deps)).status, 403);
  assert.equal(denied.calls.some(call => call[0] === "create"), false);
  const allowed = fixture();
  allowed.state.rows.bbb_owners = { user_id: actor };
  assert.equal((await handleLoadAccount(request(body), allowed.deps)).status, 200);
  assert.equal(allowed.calls.find(call => call[0] === "rpc")[2].p_crew, null);
});

test("account passwords obey the provider's UTF-8 byte limit", async () => {
  for (const [password, allowed] of [
    ["a".repeat(12), true], ["a".repeat(72), true], ["a".repeat(73), false],
    ["€".repeat(24), true], ["€".repeat(25), false], ["😀".repeat(6), false],
  ]) {
    const f = fixture();
    const response = await handleLoadAccount(request({ ...payload, password }), f.deps);
    assert.equal(response.status, allowed ? 200 : 400);
    assert.equal(f.calls.some(call => call[0] === "create"), allowed);
  }
});

test("ambiguous Auth or membership results never delete the account", async () => {
  for (const mutate of [
    ({ state }) => { state.created = new Error("network"); },
    ({ state }) => { state.created = { data: { user: null }, error: { status: 503 } }; },
    ({ state }) => { state.saved = new Error("network"); },
    ({ state }) => { state.saved = { error: { code: "", message: "network" } }; },
  ]) {
    const f = fixture();
    mutate(f);
    const response = await handleLoadAccount(request(), f.deps);
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /Do not retry/);
    assert.equal(f.calls.some(call => call[0] === "delete"), false);
  }
});

test("a confirmed membership rejection cleans up and reports cleanup failures", async () => {
  const f = fixture();
  f.state.saved = { error: { code: "23505", message: "duplicate" } };
  assert.equal((await handleLoadAccount(request(), f.deps)).status, 409);
  assert.deepEqual(f.calls.at(-1), ["delete", user]);

  for (const deleted of [{ error: { message: "unavailable" } }, new Error("network")]) {
    const g = fixture();
    g.state.saved = { error: { code: "23505", message: "duplicate" } };
    g.state.deleted = deleted;
    const response = await handleLoadAccount(request(), g.deps);
    assert.equal(response.status, 503);
    assert.match((await response.json()).error, /cleanup before retrying/);
  }
});
