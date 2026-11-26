import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { handleGroundRoute } from "./ground-breakers-routes.mjs";
import { groundOwnerDeleteDependencies } from "./ground-breakers-owner-delete.mjs";
import { createGroundBreakersHost } from "./ground-breakers-host.mjs";

const owner = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const record = "20000000-0000-4000-8000-000000000001";
const identity = { verified: true, company: "bbb", role: "owner", id: owner };
const payload = { kind: "load", id: record, version: "123", confirm: true };
function request(path, body, token = "fictional") {
  const json = body && JSON.stringify(body);
  return new Request(`https://example.invalid${path}`, {
    method: body ? "POST" : "GET",
    headers: { authorization: `Bearer ${token}`, ...(json ? { "content-type": "application/json", "content-length": String(Buffer.byteLength(json)) } : {}) },
    ...(json ? { body: json } : {})
  });
}

test("owner deletion requires the specific verified BBB owner and explicit confirmation", async () => {
  let verified = identity, calls = 0;
  const ownerDelete = { enabled: true, ownerId: owner, verifyBbbOwner: async () => verified,
    reserveAttempt: async () => true,
    list: async () => [{ id: record, label: "Fictional", version: "123", private: "excluded" }],
    remove: async (actor, kind, id, version) => {
      calls++; assert.deepEqual([actor, kind, id, version], [owner, "load", record, "123"]); return true;
    } };
  const deps = { enabled: true, ownerDelete };
  assert.equal((await handleGroundRoute(request("/owner/records/delete", payload), { enabled: true })).status, 503);
  assert.equal((await handleGroundRoute(request("/owner/records", null, ""), deps)).status, 401);
  for (const bad of [null, { ...identity, id: other }, { ...identity, role: "admin" }, { ...identity, company: "ground-breakers" }]) {
    verified = bad;
    assert.equal((await handleGroundRoute(request("/owner/records/delete", payload), deps)).status, 403);
  }
  verified = identity;
  assert.equal((await handleGroundRoute(request("/owner/records/delete", { ...payload, confirm: false }), deps)).status, 400);
  assert.equal((await handleGroundRoute(request("/owner/records/delete", { ...payload, kind: "other" }), deps)).status, 400);
  assert.equal((await handleGroundRoute(request("/owner/records/delete", { ...payload, extra: true }), deps)).status, 400);
  assert.equal(calls, 0);
  const list = await handleGroundRoute(request("/owner/records?kind=load"), deps);
  assert.deepEqual(await list.json(), { records: [{ id: record, label: "Fictional", version: "123" }] });
  assert.equal(list.headers.get("cache-control"), "no-store");
  assert.equal((await handleGroundRoute(request("/owner/records?kind=load&kind=crew"), deps)).status, 400);
  assert.deepEqual(await (await handleGroundRoute(request("/owner/records/delete", payload), deps)).json(), { deleted: true });
  assert.equal(calls, 1);
  ownerDelete.remove = async () => "linked";
  assert.equal((await handleGroundRoute(request("/owner/records/delete", payload), deps)).status, 409);
  ownerDelete.reserveAttempt = async () => false;
  assert.equal((await handleGroundRoute(request("/owner/records/delete", payload), deps)).status, 429);
  assert.equal(groundOwnerDeleteDependencies({ enabled: true }).enabled, false);
  ownerDelete.reserveAttempt = async () => true;
  ownerDelete.verifyBbbOwner = async () => { throw new Error("offline"); };
  assert.equal((await handleGroundRoute(request("/owner/records/delete", payload), deps)).status, 503);
  ownerDelete.verifyBbbOwner = async () => identity;
  ownerDelete.list = async () => Array.from({ length: 201 }, () => ({ id: record, label: "Fictional", version: "123" }));
  assert.equal((await handleGroundRoute(request("/owner/records?kind=load"), deps)).status, 503);
  assert.throws(() => createGroundBreakersHost({ enabled: true, ownerDeleteEnabled: true, contactEnabled: false,
    projectUrl: "https://example.supabase.co", anonKey: "fictional", serviceKey: "fictional",
    createClient: () => ({}), gateway: { authorizeIncoming: async () => true, reserveOwnerAttempt: async () => true },
    verifyBbbOwner: async () => identity }), /protected access is not configured/);
});

test("deletion adapter sends verified actor and maps dependency and changed-record conflicts", async () => {
  let code = null, sent;
  const deps = groundOwnerDeleteDependencies({ enabled: true, ownerId: owner, verifyBbbOwner: async () => identity,
    reserveAttempt: async () => true, projectUrl: "https://example.supabase.co", serviceKey: "fictional",
    createClient: () => ({ rpc: async (name, args) => { sent = { name, args }; return code ? { error: { code } } : { data: true }; } }) });
  assert.equal(await deps.remove(owner, "load", record, "123"), true);
  assert.deepEqual(sent, { name: "ground_breakers_owner_delete",
    args: { p_actor: owner, p_kind: "load", p_id: record, p_version: "123" } });
  for (const conflict of ["23503", "55000", "40001"]) { code = conflict; assert.equal(await deps.remove(owner, "load", record, "123"), "linked"); }
  code = "unknown";
  await assert.rejects(() => deps.remove(owner, "load", record, "123"));
});

test("service-only deletion retains dependencies, audits success, and prevents load resurrection", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
      grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;`);
    for (const file of ["ground_breakers_staff_materials_preparation.sql", "ground_breakers_properties_preparation.sql",
      "ground_breakers_loads_preparation.sql", "ground_breakers_login_preparation.sql", "ground_breakers_crew_preparation.sql",
      "ground_breakers_owner_delete_preparation.sql"]) {
      await db.exec(await readFile(new URL(`../supabase/${file}`, import.meta.url), "utf8"));
    }
    await db.query("insert into auth.users values ($1)", [other]);
    await db.query("insert into public.ground_breakers_staff_access (user_id,role,active,must_change_password) values ($1,'truck_driver',true,false)", [other]);
    const crew = (await db.query("insert into public.ground_breakers_crew(first_name,last_name,position,truck,driver_user_id) values ('Fictional','Driver','Truck Driver','Truck 1',$1) returning id", [other])).rows[0].id;
    await db.query("insert into public.ground_breakers_driver_assignments(user_id,driver_name,truck,crew_id) values ($1,'Fictional Driver','Truck 1',$2)", [other, crew]);
    const pid = (await db.query("insert into public.ground_breakers_pids(pid) values ('PID') returning id")).rows[0].id;
    const property = (await db.query("insert into public.ground_breakers_properties(pid_id,category,status,owner,phone,address) values ($1,'Haul','Active','Fictional','000','Sample') returning id", [pid])).rows[0].id;
    const material = (await db.query("insert into public.ground_breakers_materials(name,name_key) values ('Sand','sand') returning id")).rows[0].id;
    const args = [record, property, material, "2026-01-02", "2026-01-02 08:00", "2026-01-02 09:00"];
    const submit = "select public.ground_breakers_submit_load($1,$2,$3,$4::date,$5::timestamp,$6::timestamp)";
    const remove = (kind, id, version) => db.query("select public.ground_breakers_owner_delete($1,$2,$3,$4) as deleted", [owner, kind, id, version]);
    const version = async (kind, id) => (await db.query("select * from public.ground_breakers_owner_delete_list($1)", [kind])).rows.find(row => row.id === id).version;
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [other]);
    await db.exec("set role authenticated");
    await db.query(submit, args);
    await assert.rejects(() => remove("load", record, "1"));
    await assert.rejects(() => db.query("select * from public.ground_breakers_owner_delete_list('load')"));
    await assert.rejects(() => db.query("select * from public.ground_breakers_owner_deletion_audit"));
    await db.exec("reset role");
    await db.exec("set role service_role");
    const propVersion = await version("property", property), crewVersion = await version("crew", crew);
    await assert.rejects(() => remove("property", property, propVersion), error => error.code === "23503");
    await assert.rejects(() => remove("crew", crew, crewVersion), error => error.code === "55000");
    const oldVersion = await version("load", record);
    await db.exec("reset role");
    await db.query("update public.ground_breakers_loads set truck = 'Truck 2' where id = $1", [record]);
    await db.exec("set role service_role");
    await assert.rejects(() => remove("load", record, oldVersion), error => error.code === "40001");
    assert.equal((await remove("load", record, await version("load", record))).rows[0].deleted, true);
    assert.equal((await remove("load", record, oldVersion)).rows[0].deleted, false);
    assert.equal((await remove("property", property, propVersion)).rows[0].deleted, true);
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int as n from public.ground_breakers_pids")).rows[0].n, 1);
    assert.equal((await db.query("select count(*)::int as n from public.ground_breakers_owner_deletion_audit")).rows[0].n, 2);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select public.ground_breakers_load_was_deleted($1) as deleted", [record])).rows[0].deleted, true);
    await assert.rejects(() => db.query(submit, args), error => error.code === "23505");
    await assert.rejects(() => db.query("select * from public.ground_breakers_deleted_load_ids"));
    await db.exec("reset role");
    await db.query("delete from public.ground_breakers_driver_assignments where crew_id = $1", [crew]);
    await db.query("update public.ground_breakers_crew set driver_user_id = null where id = $1", [crew]);
    // An unlinked profile can still be referenced by its login; deletion must not hit the FK.
    await db.query("insert into public.ground_breakers_login_names(username,user_id,internal_email,pin_salt,pin_hash,crew_id) values ('fictional.driver',$1,$2,$3,$4,$5)",
      [other, `gb-${other}@ground-breakers.invalid`, "A".repeat(22), "B".repeat(43), crew]);
    await db.exec("set role service_role");
    assert.equal((await remove("crew", crew, await version("crew", crew))).rows[0].deleted, true);
  } finally { await db.close(); }
});
