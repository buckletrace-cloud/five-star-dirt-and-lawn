import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { groundStaffDependencies, handleGroundStaffRoute } from "./ground-breakers-staff.mjs";

const user = "10000000-0000-4000-8000-000000000001";
const other = "10000000-0000-4000-8000-000000000002";
const driver = "10000000-0000-4000-8000-000000000003";
const record = "20000000-0000-4000-8000-000000000001";
const pid = { id: null, pid: "ABC", company: "Example", contact: "Person", phone: "000",
  email: "sample@example.invalid", comments: "Sample" };
const property = { id: null, pid: "ABC", category: "Haul", status: "Active", owner: "Person",
  phone: "000", email: "", address: "Sample address", notes: "" };
const request = (path, body, token = "fictional") => new Request(`https://example.invalid${path}`, {
  method: body === undefined ? "GET" : "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
  ...(body === undefined ? {} : { body: JSON.stringify(body) })
});

test("staff routes verify identity, roles, input and grapheme limits before persistence", async () => {
  const calls = [], loadCalls = [], loginCalls = [];
  let identity = { verified: true, company: "ground-breakers", id: user, role: "foreman" };
  const deps = { enabled: true, verifyIdentity: async () => identity, staff: {
    pids: async () => [], properties: async () => [], destinations: async () => [], materials: async () => [], availableDrivers: async () => [],
    assignment: async () => ({ driver_name: "Sample", truck: "Sample" }), loads: async () => [], todayLoads: async () => [], report: async () => [],
    load: async () => null, deletedLoad: async () => false,
    submitLoad: async (...args) => { loadCalls.push(args); return { id: record }; },
    saveMaterial: async (...args) => { calls.push(args); return { id: record }; },
    save: async (...args) => { calls.push(args); return { id: record }; }
  } };
  assert.equal((await handleGroundStaffRoute(request("/staff/pids", pid))).status, 503);
  for (const bad of [null, { ...identity, company: "five-star" }, { ...identity, role: "unexpected" }]) {
    identity = bad;
    assert.equal((await handleGroundStaffRoute(request("/staff/pids", pid), deps)).status, 403);
  }
  identity = { verified: true, company: "ground-breakers", id: user, role: "truck_driver" };
  assert.equal((await handleGroundStaffRoute(request("/staff/destinations"), deps)).status, 200);
  assert.equal((await handleGroundStaffRoute(request("/staff/pids"), deps)).status, 403);
  assert.equal((await handleGroundStaffRoute(request("/staff/properties", property), deps)).status, 403);
  assert.equal((await handleGroundStaffRoute(request("/staff/report"), deps)).status, 403);
  assert.equal((await handleGroundStaffRoute(request("/staff/crew"), deps)).status, 403);
  assert.equal((await handleGroundStaffRoute(request("/staff/archive?kind=crew&archived=true"), deps)).status, 403);
  assert.equal((await handleGroundStaffRoute(request("/staff/available-drivers"), deps)).status, 403);
  assert.equal((await handleGroundStaffRoute(request("/staff/materials"), deps)).status, 200);
  assert.equal((await handleGroundStaffRoute(request("/staff/today-loads"), deps)).status, 503);
  assert.equal((await handleGroundStaffRoute(request("/staff/materials", { name: "Sand" }), deps)).status, 403);
  assert.equal((await handleGroundStaffRoute(request("/staff/assignment"), deps)).status, 200);
  assert.equal((await (await handleGroundStaffRoute(request(`/staff/loads/${record}`), deps)).json()).load, null);
  deps.staff.deletedLoad = async () => true;
  assert.deepEqual(await (await handleGroundStaffRoute(request(`/staff/loads/${record}`), deps)).json(), { load: null, deleted: true });
  assert.equal((await handleGroundStaffRoute(request("/staff/loads?load_date=2026-02-30"), deps)).status, 400);
  const load = { id: record, property_id: user, material_id: other, load_date: "2026-02-28",
    pickup: "2026-02-28T08:00", dropoff: "2026-02-28T09:00" };
  assert.equal((await handleGroundStaffRoute(request("/staff/loads", { ...load, driver_id: other }), deps)).status, 400);
  assert.equal((await handleGroundStaffRoute(request("/staff/loads", { ...load, pickup: "2026-02-30T08:00" }), deps)).status, 400);
  assert.equal((await handleGroundStaffRoute(request("/staff/loads", load), deps)).status, 200);
  assert.equal(loadCalls.length, 1);
  assert.equal(loadCalls[0][0], "fictional");
  identity.role = "operator";
  assert.equal((await handleGroundStaffRoute(request("/staff/assignment"), deps)).status, 200);
  assert.equal((await handleGroundStaffRoute(request("/staff/today-loads"), { ...deps, timeZoneConfigured: true })).status, 200);
  assert.equal((await handleGroundStaffRoute(request("/staff/loads", load), deps)).status, 200);
  identity.role = "laborer";
  assert.equal((await handleGroundStaffRoute(request("/staff/loads", load), deps)).status, 200);
  assert.equal(loadCalls.length, 3);
  assert.equal((await handleGroundStaffRoute(request("/staff/crew"), deps)).status, 403);
  identity.role = "admin";
  let archiveCalls = [];
  deps.staff.archived = async (...args) => {
    archiveCalls.push(args);
    return [{ id: record, label: "Sample crew", version: "123" }];
  };
  deps.staff.setArchived = async (...args) => {
    archiveCalls.push(args);
    return { status: args[4] ? "archived" : "restored" };
  };
  const archived = await handleGroundStaffRoute(request("/staff/archive?kind=crew&archived=true"), deps);
  assert.deepEqual(await archived.json(), {
    records: [{ id: record, label: "Sample crew", version: "123" }], nextOffset: null
  });
  assert.deepEqual(archiveCalls[0], ["fictional", user, "crew", true, 0]);
  assert.equal((await handleGroundStaffRoute(request("/staff/archive?kind=crew&archived=false&extra=1"), deps)).status, 400);
  assert.equal((await handleGroundStaffRoute(request("/staff/archive", {
    kind: "crew", id: record, version: "123", archived: true
  }), deps)).status, 200);
  assert.deepEqual(archiveCalls[1], [user, "crew", record, "123", true]);
  deps.staff.setArchived = async () => ({ error: "conflict" });
  assert.equal((await handleGroundStaffRoute(request("/staff/archive", {
    kind: "crew", id: record, version: "123", archived: true
  }), deps)).status, 409);

  assert.equal((await handleGroundStaffRoute(request("/staff/available-drivers"), deps)).status, 200);
  assert.equal((await handleGroundStaffRoute(request(`/staff/loads/${record}`), deps)).status, 403);
  assert.equal((await handleGroundStaffRoute(request("/staff/report?load_date=2026-02-30"), deps)).status, 400);
  assert.equal((await handleGroundStaffRoute(request("/staff/report"), deps)).status, 200);
  deps.staff.report = async () => ({ error: "too_large" });
  assert.equal((await handleGroundStaffRoute(request("/staff/report"), deps)).status, 422);
  assert.equal((await handleGroundStaffRoute(request("/staff/loads", load), deps)).status, 403);
  assert.equal((await handleGroundStaffRoute(request("/staff/materials", { name: "Sand" }), deps)).status, 403);
  const crew = { id: null, first_name: "Sample", last_name: "Driver", truck: "Truck",
    dot: "", phone: "", company: "", position: "Truck Driver", driver_user_id: null };
  assert.equal((await handleGroundStaffRoute(request("/staff/crew", { ...crew, position: "Foreman", driver_user_id: user }), deps)).status, 400);
  assert.equal((await handleGroundStaffRoute(request("/staff/crew", crew), deps)).status, 200);
  identity.role = "foreman";
  assert.equal((await handleGroundStaffRoute(request("/staff/materials", { name: " " }), deps)).status, 400);
  assert.equal((await handleGroundStaffRoute(request("/staff/materials", { name: " Sand " }), deps)).status, 200);
  assert.equal(calls[1][0], user);
  assert.equal(calls[1][1], "Sand");
  identity.role = "admin";
  deps.staff.pids = async () => Array.from({ length: 101 }, (_, index) => ({ id: index }));
  const firstPage = await (await handleGroundStaffRoute(request("/staff/pids?offset=0"), deps)).json();
  assert.equal(firstPage.pids.length, 100);
  assert.equal(firstPage.nextOffset, 100);
  assert.equal((await handleGroundStaffRoute(request("/staff/pids?offset=-1"), deps)).status, 400);
  assert.equal((await handleGroundStaffRoute(request("/staff/pids", { ...pid, pid: "😀".repeat(10) }), deps)).status, 200);
  for (const invalid of [{ ...pid, pid: "😀".repeat(11) }, { ...pid, pid: "" }, { ...pid, pid: "\ud800" },
    { ...pid, company: " " }, { ...pid, comments: Array(251).fill("a").join(" ") }, { ...pid, role: "owner" }]) {
    assert.equal((await handleGroundStaffRoute(request("/staff/pids", invalid), deps)).status, 400);
  }
  assert.equal((await handleGroundStaffRoute(request("/staff/pid-property", { pid, property: { ...property, pid: "other" } }), deps)).status, 400);
  assert.equal((await handleGroundStaffRoute(request("/staff/pid-property", { pid, property }), deps)).status, 200);
  assert.equal(calls.length, 4);
  assert.equal(calls[3][0], user);
  assert.equal(calls[3][2].property.pid, "ABC");
  identity.role = "foreman";
  deps.staff.provisionCrewLogin = async (...args) => { loginCalls.push(args); return { id: record, username: "sample.user" }; };
  assert.equal((await handleGroundStaffRoute(request("/staff/crew-login",
    { profile_id: record, username: "sample.user", pin: "1234" }), deps)).status, 403);
  identity.role = "owner";
  assert.equal((await handleGroundStaffRoute(request("/staff/crew-login",
    { profile_id: record, username: "sample.user", pin: "12x4" }), deps)).status, 400);
  const login = await handleGroundStaffRoute(request("/staff/crew-login",
    { profile_id: record, username: " Sample.User ", pin: "1234" }), deps);
  assert.equal(login.status, 200);
  assert.deepEqual(await login.json(), { id: record, username: "sample.user" });
  assert.deepEqual(loginCalls[0], [user, { profile_id: record, username: "sample.user", pin: "1234" }, "owner"]);
  // Admins reach crew-login (the adapter only lets them create a new sign-in); load workers never do.
  identity.role = "admin";
  assert.equal((await handleGroundStaffRoute(request("/staff/crew-login",
    { profile_id: record, username: "new.user", pin: "4321" }), deps)).status, 200);
  assert.deepEqual(loginCalls[1], [user, { profile_id: record, username: "new.user", pin: "4321" }, "admin"]);
  deps.staff.provisionCrewLogin = async () => ({ error: "inactive" });
  assert.equal((await handleGroundStaffRoute(request("/staff/crew-login",
    { profile_id: record, username: "new.user", pin: "4321" }), deps)).status, 409);
  identity.role = "laborer";
  assert.equal((await handleGroundStaffRoute(request("/staff/crew-login",
    { profile_id: record, username: "new.user", pin: "4321" }), deps)).status, 403);

  // Crew status: managers only, strict body, mapped errors.
  const statusCalls = [];
  deps.staff.setCrewStatus = async (...args) => { statusCalls.push(args); return { status: args[2].toLowerCase() }; };
  assert.equal((await handleGroundStaffRoute(request("/staff/crew-status", { id: record, status: "Inactive" }), deps)).status, 403);
  for (const managerRole of ["owner", "foreman", "admin"]) {
    identity.role = managerRole;
    const changed = await handleGroundStaffRoute(request("/staff/crew-status", { id: record, status: "Inactive" }), deps);
    assert.equal(changed.status, 200);
    assert.deepEqual(await changed.json(), { status: "Inactive" });
  }
  assert.deepEqual(statusCalls[0], [user, record, "Inactive"]);
  for (const bad of [{ id: record, status: "Paused" }, { id: "x", status: "Active" }, { id: record, status: "Active", extra: 1 }]) {
    assert.equal((await handleGroundStaffRoute(request("/staff/crew-status", bad), deps)).status, 400);
  }
  deps.staff.setCrewStatus = async () => ({ error: "denied" });
  assert.equal((await handleGroundStaffRoute(request("/staff/crew-status", { id: record, status: "Active" }), deps)).status, 403);
  deps.staff.setCrewStatus = async () => ({ error: "archived" });
  assert.equal((await handleGroundStaffRoute(request("/staff/crew-status", { id: record, status: "Active" }), deps)).status, 409);
});

test("load submissions accept optional fields and bounded weights; driver form settings are manager-only", async () => {
  let identity = { verified: true, company: "ground-breakers", id: user, role: "truck_driver" };
  const submitted = [], saved = [];
  const deps = { enabled: true, verifyIdentity: async () => identity, staff: {
    submitLoad: async (...args) => { submitted.push(args[1]); return { id: record }; },
    loadForm: async () => ({ material: true, pickup: false, dropoff: false, in_weight: true, exit_weight: true }),
    saveLoadForm: async (...args) => { saved.push(args); return { ok: true }; }
  } };
  const base = { id: record, property_id: user, load_date: "2026-11-30" };
  assert.equal((await handleGroundStaffRoute(request("/staff/loads", { ...base, material_id: other, in_weight: 15000, exit_weight: 999999 }), deps)).status, 200);
  assert.deepEqual(submitted[0], { ...base, material_id: other, pickup: null, dropoff: null, in_weight: 15000, exit_weight: 999999 });
  for (const bad of [{ in_weight: 1000000 }, { in_weight: -1 }, { exit_weight: 12.5 }, { exit_weight: "100" }, { pickup: "07:00" }, { material_id: "x" }]) {
    assert.equal((await handleGroundStaffRoute(request("/staff/loads", { ...base, ...bad }), deps)).status, 400);
  }
  deps.staff.submitLoad = async () => ({ error: "incomplete" });
  assert.equal((await handleGroundStaffRoute(request("/staff/loads", base), deps)).status, 422);
  const read = await handleGroundStaffRoute(request("/staff/load-form"), deps);
  assert.equal(read.status, 200);
  assert.deepEqual((await read.json()).settings, { material: true, pickup: false, dropoff: false, in_weight: true, exit_weight: true });
  const all = { material: true, pickup: true, dropoff: true, in_weight: true, exit_weight: false };
  assert.equal((await handleGroundStaffRoute(request("/staff/load-form", all), deps)).status, 403);
  identity.role = "admin";
  assert.equal((await handleGroundStaffRoute(request("/staff/load-form", { ...all, extra: true }), deps)).status, 400);
  assert.equal((await handleGroundStaffRoute(request("/staff/load-form", { ...all, pickup: "yes" }), deps)).status, 400);
  assert.equal((await handleGroundStaffRoute(request("/staff/load-form", all), deps)).status, 200);
  assert.deepEqual(saved[0], [user, all]);
});

test("customer routes are manager-only, validate details and map conversion conflicts", async () => {
  let identity = { verified: true, company: "ground-breakers", id: user, role: "truck_driver" };
  const saved = [];
  const deps = { enabled: true, verifyIdentity: async () => identity, staff: {
    customers: async () => [{ id: record, name: "Pat Example" }],
    saveCustomer: async (...args) => { saved.push(args); return { id: record }; }
  } };
  const customer = { id: null, source_request_id: other, name: " Pat Example ", phone: "417-555-0100", email: "pat@example.invalid",
    address: "1 Example Rd", pid: "GB-101", notes: "Building pad" };
  assert.equal((await handleGroundStaffRoute(request("/staff/customers"), deps)).status, 403);
  assert.equal((await handleGroundStaffRoute(request("/staff/customers", customer), deps)).status, 403);
  for (const managerRole of ["owner", "foreman", "admin"]) {
    identity.role = managerRole;
    assert.equal((await handleGroundStaffRoute(request("/staff/customers"), deps)).status, 200);
  }
  assert.equal((await handleGroundStaffRoute(request("/staff/customers", customer), deps)).status, 200);
  assert.deepEqual(saved[0], [user, { ...customer, name: "Pat Example" }]);
  for (const bad of [{ ...customer, name: " " }, { ...customer, pid: "ABCDEFGHIJK" }, { ...customer, email: "not-an-email" },
    { ...customer, id: record }, { ...customer, extra: true }]) {
    assert.equal((await handleGroundStaffRoute(request("/staff/customers", bad), deps)).status, 400);
  }
  assert.equal((await handleGroundStaffRoute(request("/staff/customers", { name: "Lee" }), deps)).status, 200);
  assert.deepEqual(saved[1][1], { id: null, source_request_id: null, name: "Lee", phone: "", email: "", address: "", pid: "", notes: "" });
  deps.staff.saveCustomer = async () => ({ error: "conflict" });
  assert.equal((await handleGroundStaffRoute(request("/staff/customers", customer), deps)).status, 409);
});

test("equipment and work order routes are manager-only and validate quotes, dates, PIDs and links", async () => {
  let identity = { verified: true, company: "ground-breakers", id: user, role: "laborer" };
  const saved = [], statuses = [];
  const deps = { enabled: true, verifyIdentity: async () => identity, staff: {
    equipment: async () => [], workOrders: async () => [],
    saveEquipment: async (...args) => { saved.push(args); return { id: record }; },
    saveWorkOrder: async (...args) => { saved.push(args); return { id: record }; },
    setWorkOrderStatus: async (...args) => { statuses.push(args); return { status: args[2] }; }
  } };
  const equipment = { id: null, unit: "E-1", type: "Excavator", make: "Caterpillar", model: "320", year: 2019, serial: "", status: "Available", notes: "" };
  const order = { id: null, status: "Open", customer_id: other, customer_name: "Pat", customer_phone: "", customer_email: "pat@example.invalid",
    address: "1 Example Rd", pid: "GB-101", work: "Building pad", notes: "", scheduled_date: "2026-12-02",
    equipment_ids: [record, record], crew_ids: [driver], quote_amount: 4850.5 };
  for (const path of ["/staff/equipment", "/staff/work-orders"]) assert.equal((await handleGroundStaffRoute(request(path), deps)).status, 403);
  assert.equal((await handleGroundStaffRoute(request("/staff/work-orders/status", { id: record, status: "Closed" }), deps)).status, 403);
  identity.role = "admin";
  assert.equal((await handleGroundStaffRoute(request("/staff/equipment"), deps)).status, 200);
  assert.equal((await handleGroundStaffRoute(request("/staff/work-orders"), deps)).status, 200);
  assert.equal((await handleGroundStaffRoute(request("/staff/equipment", equipment), deps)).status, 200);
  assert.equal((await handleGroundStaffRoute(request("/staff/work-orders", order), deps)).status, 200);
  assert.deepEqual(saved[1][1].equipment_ids, [record]);
  assert.equal(saved[1][1].quote_amount, 4850.5);
  assert.equal((await handleGroundStaffRoute(request("/staff/work-orders", { ...order, quote_amount: 19.99 }), deps)).status, 200);
  for (const bad of [{ ...equipment, type: " " }, { ...equipment, year: 1800 }, { ...equipment, status: "Lost" }]) {
    assert.equal((await handleGroundStaffRoute(request("/staff/equipment", bad), deps)).status, 400);
  }
  for (const bad of [{ ...order, work: " " }, { ...order, status: "Done" }, { ...order, quote_amount: -1 },
    { ...order, quote_amount: 1.234 }, { ...order, quote_amount: "100" }, { ...order, quote_amount: 100000000 },
    { ...order, scheduled_date: "2026-02-30" }, { ...order, pid: "ABCDEFGHIJK" }, { ...order, crew_ids: ["x"] }, { ...order, extra: 1 }]) {
    assert.equal((await handleGroundStaffRoute(request("/staff/work-orders", bad), deps)).status, 400);
  }
  const changed = await handleGroundStaffRoute(request("/staff/work-orders/status", { id: record, status: "In-Progress" }), deps);
  assert.deepEqual(await changed.json(), { status: "In-Progress" });
  assert.equal((await handleGroundStaffRoute(request("/staff/work-orders/status", { id: record, status: "Paused" }), deps)).status, 400);
  deps.staff.saveWorkOrder = async () => ({ error: "missing" });
  assert.equal((await handleGroundStaffRoute(request("/staff/work-orders", order), deps)).status, 404);
});

test("crew sign-in provisioning: admins create only, never change, never Foreman; inactive crew refused", async () => {
  const profile = { id: record, first_name: "Sample", last_name: "Person", truck: "T", dot: "", phone: "", company: "",
    position: "Laborer", driver_user_id: null, status: "Active" };
  let mapped = null, created = 0;
  const adapter = groundStaffDependencies({ enabled: true, projectUrl: "https://example.supabase.co",
    anonKey: "fictional", serviceKey: "fictional", pinPepper: "fictional-pin-pepper-that-is-more-than-32-characters",
    createClient: () => ({
      from: table => ({
        select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === "ground_breakers_crew" ? { ...profile } : mapped }) }) }),
        insert: async () => ({}), delete: () => ({ eq: async () => ({}) })
      }),
      auth: { admin: { createUser: async () => { created++; return { data: { user: { id: other, email: `gb-${other}@ground-breakers.invalid` } } }; } } },
      rpc: async () => ({ data: record })
    }) });
  const provision = (role, value = {}) => adapter.staff.provisionCrewLogin(user, { profile_id: record, username: "sample", pin: "1234", ...value }, role);
  assert.deepEqual(await provision(undefined), { error: "denied" });
  assert.deepEqual(await provision("foreman"), { error: "denied" });
  assert.equal(created, 0);
  assert.deepEqual(await provision("admin"), { id: other, username: "sample" });
  assert.equal(created, 1);
  profile.position = "Foreman";
  assert.deepEqual(await provision("admin"), { error: "denied" });
  profile.position = "Laborer";
  mapped = { user_id: other, username: "sample" };
  assert.deepEqual(await provision("admin", { username: "changed" }), { error: "denied" });
  mapped = null;
  profile.status = "Inactive";
  assert.deepEqual(await provision("owner"), { error: "inactive" });
  assert.deepEqual(await provision("admin"), { error: "inactive" });
  assert.equal(created, 1);
});

test("staff adapter uses verified user and scoped membership instead of request claims", async () => {
  const rpcCalls = [];
  const adapter = groundStaffDependencies({ enabled: true, projectUrl: "https://example.supabase.co",
    anonKey: "fictional", serviceKey: "fictional", pinPepper: "fictional-pin-pepper-that-is-more-than-32-characters",
    createClient: (_url, key) => ({
      auth: { getUser: async () => ({ data: { user: { id: user } } }) },
      rpc: async (name, args) => {
        rpcCalls.push([key, name, args]);
        if (name === "ground_breakers_staff_role") return { data: "foreman" };
        return { data: record };
      }
    }) });
  const identity = await adapter.verifyIdentity("fictional");
  assert.equal(identity.id, user);
  assert.equal(identity.role, "foreman");
  assert.equal((await adapter.staff.save(identity.id, "/staff/pid-property", { pid, property })).id, record);
  assert.equal(rpcCalls[1][0], "fictional");
  assert.equal(rpcCalls[1][1], "ground_breakers_save_pid_property");
  assert.equal(rpcCalls[1][2].p_user, user);
  assert.equal(rpcCalls[1][2].p_pid_phone, pid.phone);
  assert.equal((await adapter.staff.saveMaterial(identity.id, "\u0130")).id, record);
  assert.equal(rpcCalls[2][1], "ground_breakers_save_material");
  assert.equal(rpcCalls[2][2].p_user, user);
  assert.equal(rpcCalls[2][2].p_key, "i\u0307");
  assert.equal(groundStaffDependencies().enabled, false);
});

test("isolated SQL enforces staff roles, private fields, exact PIDs and atomic property changes", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;`);
    for (const file of ["ground_breakers_staff_materials_preparation.sql", "ground_breakers_properties_preparation.sql"]) {
      await db.exec(await readFile(new URL(`../supabase/${file}`, import.meta.url), "utf8"));
    }
    await db.query("insert into auth.users values ($1), ($2), ($3)", [user, other, driver]);
    await db.query("insert into public.ground_breakers_staff_access (user_id,role,active,must_change_password) values ($1, 'admin', true, false), ($2, 'truck_driver', true, false)", [user, driver]);
    const savePid = "select public.ground_breakers_save_pid($1,$2,$3,$4,$5,$6,$7,$8) as id";
    const saveProperty = "select public.ground_breakers_save_property($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) as id";
    const both = "select public.ground_breakers_save_pid_property($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) as id";
    const propertyArgs = [user, null, "ABC", "Haul", "Active", "Person", "000", "", "Sample address", ""];
    await db.query("update public.ground_breakers_staff_access set must_change_password = true where user_id = $1", [user]);
    await db.exec("set role service_role");
    await assert.rejects(() => db.query(savePid, [user, null, "BLOCKED", "Example", "", "", "", ""]));
    await assert.rejects(() => db.query(saveProperty, propertyArgs));
    await assert.rejects(() => db.query(both, [user, null, "BLOCKED", "Example", "", "", "", "", "Haul", "Active", "Person", "000", "", "Address", ""]));
    await db.exec("reset role");
    await db.query("update public.ground_breakers_staff_access set must_change_password = false where user_id = $1", [user]);
    await db.exec("set role service_role");
    const pidId = (await db.query(savePid, [user, null, "ABC", "Example", "Person", "000", "", ""])).rows[0].id;
    const propertyId = (await db.query(saveProperty, propertyArgs)).rows[0].id;
    await assert.rejects(() => db.query(saveProperty, propertyArgs));
    await assert.rejects(() => db.query(savePid, [other, null, "BAD", "Example", "", "", "", ""]));
    await assert.rejects(() => db.query(both, [user, null, "ROLLBACK", "Example", "", "", "", "", "bad", "Active", "Person", "000", "", "Address", ""]));
    await assert.rejects(() => db.query(both, [user, pidId, "NEW", "Example", "", "", "", "", "Haul", "Active", "Person", "000", "", "Address", ""]));
    await db.query(savePid, [user, pidId, "abc", "Example", "Person", "000", "", ""]);
    await db.query(savePid, [user, null, "\u00e9", "Example", "", "", "", ""]);
    await db.query(savePid, [user, null, "e\u0301", "Example", "", "", "", ""]);
    await db.exec("reset role");
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [user]);
    await db.exec("set role authenticated");
    await assert.rejects(() => db.query(savePid, [user, null, "DIRECT", "Example", "", "", "", ""]));
    await db.exec("reset role");
    assert.equal((await db.query("select count(*)::int as n from public.ground_breakers_pids where pid = 'ROLLBACK'")).rows[0].n, 0);
    assert.equal((await db.query("select pid_id from public.ground_breakers_properties where id = $1", [propertyId])).rows[0].pid_id, pidId);
    await db.query("select set_config('request.jwt.claim.sub', $1, false)", [driver]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select count(*)::int as n from public.ground_breakers_properties")).rows[0].n, 0);
    assert.equal((await db.query("select count(*)::int as n from public.ground_breakers_pids")).rows[0].n, 0);
    const destinations = (await db.query("select * from public.ground_breakers_active_destinations()")).rows;
    assert.equal(destinations.length, 1);
    assert.equal(destinations[0].pid, "abc");
    assert.deepEqual(Object.keys(destinations[0]), ["id", "pid", "address", "category"]);
    await assert.rejects(() => db.query(savePid, [driver, null, "BAD", "Example", "", "", "", ""]));
    await db.exec("reset role");
    await db.query("update public.ground_breakers_properties set status = 'Inactive' where id = $1", [propertyId]);
    await db.exec("set role authenticated");
    assert.equal((await db.query("select * from public.ground_breakers_active_destinations()")).rows.length, 0);
  } finally { await db.close(); }
});

test("staff HTTP handler and fake provider persist only for verified active managers", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create role service_role;
      create schema auth; create table auth.users (id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$
        select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
      $$; grant usage on schema auth to authenticated; grant execute on function auth.uid() to authenticated;`);
    for (const file of ["ground_breakers_staff_materials_preparation.sql", "ground_breakers_properties_preparation.sql"]) {
      await db.exec(await readFile(new URL(`../supabase/${file}`, import.meta.url), "utf8"));
    }
    await db.query("insert into auth.users values ($1), ($2)", [user, other]);
    await db.query("insert into public.ground_breakers_staff_access (user_id,role,active,must_change_password) values ($1, 'foreman', true, false)", [user]);
    const createClient = (_url, key, options) => {
      const token = options.global?.headers.Authorization.slice(7);
      return {
        auth: { getUser: async () => ({ data: { user: { id: token } } }) },
        rpc: async (name, args) => {
          if (key === "public") {
            await db.query("select set_config('request.jwt.claim.sub', $1, false)", [token]);
            await db.exec("set role authenticated");
            try { return { data: (await db.query("select public.ground_breakers_staff_role() as role")).rows[0].role }; }
            finally { await db.exec("reset role"); }
          }
          assert.equal(key, "service");
          assert.equal(name, "ground_breakers_save_pid_property");
          const fields = ["p_user", "p_pid_id", "p_pid", "p_company", "p_contact", "p_pid_phone", "p_pid_email",
            "p_comments", "p_category", "p_status", "p_owner", "p_phone", "p_email", "p_address", "p_notes"];
          await db.exec("set role service_role");
          try {
            const placeholders = fields.map((_, i) => `$${i + 1}`).join(",");
            const result = await db.query(`select public.ground_breakers_save_pid_property(${placeholders}) as id`, fields.map(field => args[field]));
            return { data: result.rows[0].id };
          } catch (error) { return { error }; }
          finally { await db.exec("reset role"); }
        }
      };
    };
    const deps = groundStaffDependencies({ enabled: true, projectUrl: "https://example.supabase.co", anonKey: "public",
      serviceKey: "service", pinPepper: "fictional-pin-pepper-that-is-more-than-32-characters", createClient });
    assert.equal((await handleGroundStaffRoute(request("/staff/pid-property", { pid, property }, other), deps)).status, 403);
    assert.equal((await handleGroundStaffRoute(request("/staff/pid-property", { pid, property }, user), deps)).status, 200);
    assert.equal((await handleGroundStaffRoute(request("/staff/pid-property", { pid, property }, user), deps)).status, 409);
    assert.equal((await db.query("select count(*)::int as n from public.ground_breakers_properties")).rows[0].n, 1);
    await db.query("update public.ground_breakers_staff_access set active = false where user_id = $1", [user]);
    assert.equal((await handleGroundStaffRoute(request("/staff/pid-property", { pid: { ...pid, pid: "OTHER" }, property: { ...property, pid: "OTHER" } }, user), deps)).status, 403);
  } finally { await db.close(); }
});

test("crew list reads login names with the service key instead of embedding a table users cannot read", async () => {
  const selects = [];
  const query = (key, table, rows) => ({ select(columns) { selects.push([key, table, columns]); return this; },
    order() { return this; }, range: async () => ({ data: rows }), in: async () => ({ data: [{ crew_id: record, username: "sample.user" }] }) });
  const adapter = groundStaffDependencies({ enabled: true, projectUrl: "https://example.supabase.co",
    anonKey: "public", serviceKey: "private", pinPepper: "fictional-pin-pepper-that-is-more-than-32-characters",
    createClient: (_url, key) => ({ from: table => query(key, table, [{ id: record, first_name: "A", last_name: "B" }]) }) });
  const rows = await adapter.staff.crew("fictional", 0);
  assert.equal(rows[0].login_username, "sample.user");
  assert.equal(selects.find(item => item[1] === "ground_breakers_crew")[0], "public");
  assert.ok(!selects.find(item => item[1] === "ground_breakers_crew")[2].includes("login_names"));
  assert.equal(selects.find(item => item[1] === "ground_breakers_login_names")[0], "private");
});
