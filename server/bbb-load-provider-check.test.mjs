import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { runInNewContext } from "node:vm";

const html = await readFile(new URL("../supabase/tests/bbb_load_provider_check.html", import.meta.url), "utf8");
const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(script);

function page(fetch) {
  const elements = {
    url: { value: "https://testproject.supabase.co" },
    key: { value: "sb_publishable_test" },
    password: { value: "private-test-password" },
    status: { textContent: "" },
    submit: { disabled: false },
    form: { addEventListener(_type, callback) { this.callback = callback; } },
  };
  let nextId = 0;
  const crypto = {
    randomUUID() { return `00000000-0000-4000-8000-${String(++nextId).padStart(12, "0")}`; },
  };
  runInNewContext(script, {
    URL, crypto, fetch, atob, document: { getElementById: id => elements[id] },
  });
  return { elements, run: () => elements.form.callback({ preventDefault() {} }) };
}

function response(data, status = 200) {
  return new Response(JSON.stringify(data), { status });
}

test("test page refuses an unmarked project before sending the password", async () => {
  const calls = [];
  const p = page(async (url, options) => {
    calls.push({ url, options });
    return response("not-a-test-project");
  });
  await p.run();
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /bbb_load_test_marker$/);
  assert.doesNotMatch(JSON.stringify(calls), /private-test-password/);
  assert.match(p.elements.status.textContent, /not the marked test project/);
  assert.equal(p.elements.password.value, "");
  assert.equal(p.elements.key.value, "");
});

test("test page rejects secret keys and non-Supabase URLs before making requests", async () => {
  for (const [url, key] of [
    ["https://testproject.supabase.co", "sb_secret_example"],
    ["https://evil.example", "sb_publishable_test"],
  ]) {
    let calls = 0;
    const p = page(async () => { calls++; return response(null); });
    p.elements.url.value = url;
    p.elements.key.value = key;
    await p.run();
    assert.equal(calls, 0);
    assert.match(p.elements.status.textContent, /STOP:/);
  }
});

test("test page checks provider integration and revocation without disclosing credentials", async () => {
  const state = { historyArchived: false, driverArchived: false, companyArchived: false };
  const calls = [];
  const p = page(async (url, options) => {
    const path = new URL(url).pathname;
    const token = options.headers.Authorization?.replace("Bearer ", "");
    const body = options.body ? JSON.parse(options.body) : {};
    calls.push({ url, options });
    assert.equal(options.redirect, "error");
    if (path.endsWith("/bbb_load_test_marker")) return response("bbb-load-disposable-v1");
    if (path.endsWith("/auth/v1/token")) {
      if (body.email === "load-log-test-owner@example.com") return response({ access_token: "owner", user: { id: "owner-id" } });
      if (body.email.startsWith("6c61")) return response({ access_token: "admin", user: { id: "admin-id" } });
      if (body.email.startsWith("6c64")) return response({ access_token: "driver", user: { id: "driver-id" } });
    }
    if (path.endsWith("/bbb-load-accounts")) {
      if (body.password.length === 73) return response({}, 400);
      assert.equal(Buffer.byteLength(body.password, "utf8"), 72);
      return state.companyArchived ? response({}, 404) : response({ ok: true });
    }
    if (path.endsWith("/bbb_load_companies") && options.method === "GET") return response([]);
    if (path.endsWith("/bbb_load_companies") || path.endsWith("/bbb_load_crew")) return response([body]);
    if (path.endsWith("/bbb_load_set_item_archived")) {
      if (body.p_type === "crew" && token === "admin") return response({}, 403);
      if (body.p_type === "user") state.driverArchived = body.p_archived;
      if (body.p_type === "company") state.companyArchived = body.p_archived;
      return response(null);
    }
    if (path.endsWith("/bbb_load_submit")) return state.driverArchived ? response({}, 403) : response(1);
    if (path.endsWith("/bbb_load_set_history_archived")) {
      if (token === "admin") return response({}, 403);
      state.historyArchived = body.p_archived;
      return response(null);
    }
    if (path.endsWith("/bbb_load_records")) {
      if (token === "driver" || (token === "admin" && (state.companyArchived || state.historyArchived))) return response([]);
      return response([{ id: "load-id", archived_at: state.historyArchived ? "2026-01-01" : null }]);
    }
    if (path.endsWith("/bbb_load_members")) return response(state.driverArchived ? [] : [{ user_id: "driver-id" }]);
    throw new Error(`Unexpected mock request: ${path}`);
  });
  await p.run();
  assert.match(p.elements.status.textContent, /PASS:/);
  assert.doesNotMatch(p.elements.status.textContent, /private-test-password|sb_publishable_test|Bearer/);
  assert.equal(state.companyArchived, false);
  assert.equal(state.driverArchived, false);
  assert.equal(state.historyArchived, false);
  assert.ok(calls.length > 20);
});
