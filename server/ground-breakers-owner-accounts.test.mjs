import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { handleGroundRoute } from "./ground-breakers-routes.mjs";
import { createBbbOwnerVerifier, groundOwnerAccountDependencies } from "./ground-breakers-owner-accounts.mjs";
import { createGroundBreakersHost } from "./ground-breakers-host.mjs";

const owner = "10000000-0000-4000-8000-000000000001";
const target = "10000000-0000-4000-8000-000000000002";
const request = (body = { user_id: target }, auth = "Bearer fictional") => {
  const json = JSON.stringify(body);
  return new Request("https://example.invalid/owner/accounts/suspend", { method: "POST",
    headers: { authorization: auth, "content-type": "application/json", "content-length": String(Buffer.byteLength(json)) }, body: json });
};

test("BBB owner verifier checks provider identity and central owner membership on every call", async () => {
  let user = owner, membership = owner, identityError = null, membershipError = null, optionsSeen;
  const options = { ownerAuthUrl: "https://central.supabase.co", ownerAuthPublicKey: "fictional-public",
    createClient: (url, key, settings) => {
      assert.equal(url, options.ownerAuthUrl); assert.equal(key, options.ownerAuthPublicKey); optionsSeen = settings;
      return {
        auth: { getUser: async token => { assert.equal(token, "fictional-token");
          return identityError ? { error: identityError } : { data: { user: { id: user } } }; } },
        from: table => { assert.equal(table, "bbb_owners"); return {
          select: columns => { assert.equal(columns, "user_id"); return {
            eq: (field, value) => { assert.equal(field, "user_id"); assert.equal(value, user); return {
              maybeSingle: async () => membershipError ? { error: membershipError } : { data: membership ? { user_id: membership } : null }
            }; }
          }; }
        }; }
      };
    } };
  assert.equal(createBbbOwnerVerifier({ ...options, ownerAuthUrl: "http://example.invalid" }), null);
  const verify = createBbbOwnerVerifier(options);
  assert.deepEqual(await verify("fictional-token"), { verified: true, company: "bbb", role: "owner", id: owner });
  assert.equal(optionsSeen.global.headers.Authorization, "Bearer fictional-token");
  assert.equal(optionsSeen.auth.persistSession, false);
  membership = target;
  assert.equal(await verify("fictional-token"), null);
  membership = null;
  assert.equal(await verify("fictional-token"), null);
  membershipError = { code: "offline" };
  await assert.rejects(() => verify("fictional-token"));
  membershipError = null;
  identityError = { status: 401 };
  assert.equal(await verify("fictional-token"), null);
  identityError = { status: 503 };
  await assert.rejects(() => verify("fictional-token"));
  identityError = null; user = "invalid";
  assert.equal(await verify("fictional-token"), null);
});

test("suspension requires the verified BBB owner and fails closed at every boundary", async () => {
  let identity = { verified: true, company: "bbb", role: "owner", id: owner }, attempts = 0, calls = [];
  const deps = { enabled: true, ownerAccounts: { enabled: true,
    reserveAttempt: async () => { attempts++; return true; }, verifyBbbOwner: async () => identity,
    suspend: async (...args) => { calls.push(args); return "suspended"; } } };
  assert.equal((await handleGroundRoute(request(), { enabled: true })).status, 503);
  assert.equal((await handleGroundRoute(request({}, ""), deps)).status, 401);
  for (const bad of [null, { ...identity, verified: false }, { ...identity, company: "ground-breakers" },
    { ...identity, role: "foreman" }, { ...identity, id: "invalid" }]) {
    identity = bad;
    assert.equal((await handleGroundRoute(request(), deps)).status, 403);
  }
  assert.equal(calls.length, 0);
  identity = { verified: true, company: "bbb", role: "owner", id: owner };
  assert.equal((await handleGroundRoute(request({ user_id: target, actor: owner }), deps)).status, 400);
  const response = await handleGroundRoute(request(), deps);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { status: "suspended", provider_revocation_pending: true });
  assert.deepEqual(calls, [[owner, target]]);
  deps.ownerAccounts.reserveAttempt = async () => false;
  assert.equal((await handleGroundRoute(request(), deps)).status, 429);
  assert.equal(attempts, 7);
  deps.ownerAccounts.reserveAttempt = async () => true;
  deps.ownerAccounts.suspend = async () => { throw new Error("offline"); };
  assert.equal((await handleGroundRoute(request(), deps)).status, 503);
  deps.ownerAccounts.verifyBbbOwner = async () => { throw new Error("offline"); };
  assert.equal((await handleGroundRoute(request(), deps)).status, 503);
});

test("owner account list requires verified BBB membership and excludes private fields", async () => {
  const listRequest = () => new Request("https://example.invalid/owner/accounts", { headers: { authorization: "Bearer fictional" } });
  let allowed = false, calls = 0;
  const deps = { enabled: true, ownerAccounts: { enabled: true,
    reserveAttempt: async () => true,
    verifyBbbOwner: async () => allowed ? { verified: true, company: "bbb", role: "owner", id: owner } : null,
    suspend: async () => "suspended",
    list: async () => { calls++; return [{ user_id: target, username: "sample.user", role: "truck_driver", active: true, internal_email: "private" }]; } } };
  assert.equal((await handleGroundRoute(listRequest(), deps)).status, 403);
  assert.equal(calls, 0);
  allowed = true;
  const result = await handleGroundRoute(listRequest(), deps);
  assert.deepEqual(await result.json(), { accounts: [{ user_id: target, username: "sample.user", role: "truck_driver", active: true }] });
  deps.ownerAccounts.list = async () => Array(201).fill({ user_id: target, username: "sample.user", role: "truck_driver", active: true });
  assert.equal((await handleGroundRoute(listRequest(), deps)).status, 503);
});

test("suspension adapter refuses missing trust dependencies and passes only verified actor and target", async () => {
  let args;
  const options = { enabled: true, projectUrl: "https://example.supabase.co", serviceKey: "fictional",
    verifyBbbOwner: async () => null, reserveAttempt: async () => true,
    createClient: () => ({ rpc: async (name, data) => { assert.equal(name, "ground_breakers_suspend_login"); args = data; return { data: "suspended" }; } }) };
  assert.equal(groundOwnerAccountDependencies({ ...options, verifyBbbOwner: undefined }).enabled, false);
  const adapter = groundOwnerAccountDependencies(options);
  assert.equal(await adapter.suspend(owner, target), "suspended");
  assert.deepEqual(args, { p_actor: owner, p_target: target });
  assert.throws(() => createGroundBreakersHost({ ...options, ownerAccountsEnabled: true,
    anonKey: "fictional", gateway: { authorizeIncoming: async () => true, reserveAttempt: async () => true } }), /protected access is not configured/);
});

test("service-only suspension atomically revokes Ground Breakers access and records one audit event", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;`);
    for (const file of ["ground_breakers_staff_materials_preparation.sql", "ground_breakers_login_preparation.sql",
      "ground_breakers_contact_preparation.sql", "ground_breakers_owner_suspension_preparation.sql"]) {
      await db.exec(await readFile(new URL(`../supabase/${file}`, import.meta.url), "utf8"));
    }
    await db.query("insert into auth.users values ($1), ($2)", [owner, target]);
    await db.query("insert into public.ground_breakers_staff_access (user_id,role,active,must_change_password) values ($1,'owner',true,false),($2,'admin',true,false)", [owner, target]);
    await db.query(`insert into public.ground_breakers_login_names
      (username,user_id,internal_email,pin_salt,pin_hash) values
      ('admin.user',$1,'gb-20000000-0000-4000-8000-000000000001@ground-breakers.invalid',
        'AAAAAAAAAAAAAAAAAAAAAA','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA'),
      ('owner.user',$2,'gb-20000000-0000-4000-8000-000000000002@ground-breakers.invalid',
        'AAAAAAAAAAAAAAAAAAAAAA','AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA')`, [target, owner]);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [target]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select public.ground_breakers_can_read_inbox() as allowed")).rows[0].allowed, true);
    await assert.rejects(() => db.query("select public.ground_breakers_suspend_login($1,$2)", [owner, target]));
    await assert.rejects(() => db.query("select * from public.ground_breakers_account_events"));
    await assert.rejects(() => db.query("select * from public.ground_breakers_list_logins()"));
    await db.exec("reset role");
    await db.exec("alter table public.ground_breakers_account_events add constraint fictional_failure check (action <> 'suspend')");
    await db.exec("set role service_role");
    assert.deepEqual((await db.query("select * from public.ground_breakers_list_logins()")).rows,
      [{ user_id: target, username: "admin.user", role: "admin", active: true }]);
    assert.equal((await db.query("select public.ground_breakers_suspend_login($1,$2) as result", [owner, owner])).rows[0].result, "missing");
    await assert.rejects(() => db.query("select public.ground_breakers_suspend_login($1,$2)", [owner, target]));
    await db.exec("reset role");
    assert.equal((await db.query("select active from public.ground_breakers_staff_access where user_id = $1", [target])).rows[0].active, true);
    await db.exec("alter table public.ground_breakers_account_events drop constraint fictional_failure");
    await db.exec("set role service_role");
    assert.equal((await db.query("select public.ground_breakers_suspend_login($1,$2) as result", [owner, target])).rows[0].result, "suspended");
    assert.equal((await db.query("select public.ground_breakers_suspend_login($1,$2) as result", [owner, target])).rows[0].result, "already_suspended");
    assert.equal((await db.query("select * from public.ground_breakers_login_identity('admin.user')")).rows.length, 0);
    await db.exec("reset role");
    assert.deepEqual((await db.query("select actor_id,target_id,action from public.ground_breakers_account_events")).rows,
      [{ actor_id: owner, target_id: target, action: "suspend" }]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select public.ground_breakers_can_read_inbox() as allowed")).rows[0].allowed, false);
    assert.equal((await db.query("select public.ground_breakers_staff_role() as role")).rows[0].role, null);
  } finally { await db.close(); }
});
