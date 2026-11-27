import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

async function setup() {
  const elements = new Map();
  function element(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        value: "", disabled: false, textContent: "", innerHTML: "", listeners: {},
        selectedOptions: [{ textContent: "Example Company" }],
        classList: { add() {}, remove() {}, contains() { return false; } },
        addEventListener(type, handler) { this.listeners[type] = handler; },
        replaceChildren() { this.innerHTML = ""; },
        reset() {},
      });
    }
    return elements.get(id);
  }
  const calls = [];
  let response = { data: null, error: new Error("offline"), status: 503 };
  const client = {
    async rpc(name, payload) { calls.push({ name, payload }); return response; },
  };
  const context = vm.createContext({
    $, console, calls, client,
    document: { body: { classList: { add() {}, remove() {} } } },
    window: { addEventListener() {}, print() {} },
    bbbLoadMembership: null, bbbOwnerSignedIn: true, bbbOwnerClient: client,
    bbbLoadSaving: false, bbbLoadActiveClient: () => client, bbbLoadCanManage: () => true,
    bbbLoadError: () => "Could not save.", bbbLoadNewId: () => "next-request",
    todayLocal: () => "2026-01-01", currentTime: () => "08:00",
    formatDisplayDate: value => value, showScreen() {},
    escapeHtml: value => String(value).replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;"),
  });
  function $(id) { return element(id); }
  vm.runInContext(await readFile(new URL("../bbb-load-records.js", import.meta.url), "utf8"), context);
  return { element, calls, context, setResponse(value) { response = value; } };
}

test("load submission keeps its request id across an uncertain result", async () => {
  const f = await setup();
  for (const [id, value] of Object.entries({
    bbbEntryCompany: "company", bbbEntryDriver: "driver", bbbEntryDate: "2026-01-01",
    bbbEntryPid: "PID", bbbEntryPickup: "Pickup", bbbEntryDropoff: "Drop-off",
    bbbEntryPickupTime: "08:00", bbbEntryDropoffTime: "09:00", bbbEntryMaterial: "Gravel",
  })) f.element(id).value = value;
  vm.runInContext('bbbEntryRequestId = "original-request"', f.context);
  const submit = f.element("bbbLoadEntryForm").listeners.submit;
  await submit({ preventDefault() {} });
  assert.match(f.element("bbbEntryStatus").textContent, /Retry with the same details/);
  f.element("bbbEntryPid").value = "changed";
  await submit({ preventDefault() {} });
  assert.equal(f.calls.length, 1);
  assert.match(f.element("bbbEntryStatus").textContent, /previous submission was not confirmed/);
  f.element("bbbEntryPid").value = "PID";
  f.setResponse({ data: 4, error: null, status: 200 });
  await submit({ preventDefault() {} });
  assert.equal(f.calls.length, 2);
  assert.equal(f.calls[1].payload.p_request_id, "original-request");
  assert.equal(f.element("bbbEntryStatus").textContent, "Load 4 saved for this driver and date.");
});

test("history archive controls are owner-only and omitted from print tables", async () => {
  const f = await setup();
  const row = {
    id: "load", load_number: 1, load_date: "2026-01-01", driver_name: "<Driver>",
    truck_number: "1", pickup_destination: "Pickup", dropoff_destination: "Drop-off",
    pickup_time: "08:00:00", dropoff_time: "09:00:00", material: "Gravel",
  };
  f.context.row = row;
  f.element("bbbHistoryArchiveMode").value = "active";
  vm.runInContext("bbbHistoryArchiveAuthorized = true", f.context);
  const screen = vm.runInContext("bbbHistoryTable([row], true)", f.context);
  assert.match(screen, /data-bbb-history-archive="load"/);
  assert.match(screen, /&lt;Driver&gt;/);
  assert.doesNotMatch(vm.runInContext("bbbHistoryTable([row])", f.context), /data-bbb-history-archive/);
  vm.runInContext("bbbHistoryArchiveAuthorized = false", f.context);
  assert.doesNotMatch(vm.runInContext("bbbHistoryTable([row], true)", f.context), /data-bbb-history-archive/);
});

test("a confirmed load stays confirmed if the next secure ID cannot be generated", async () => {
  const f = await setup();
  for (const [id, value] of Object.entries({
    bbbEntryCompany: "company", bbbEntryDriver: "driver", bbbEntryDate: "2026-01-01",
    bbbEntryPid: "PID", bbbEntryPickup: "Pickup", bbbEntryDropoff: "Drop-off",
    bbbEntryPickupTime: "08:00", bbbEntryDropoffTime: "09:00", bbbEntryMaterial: "Gravel",
  })) f.element(id).value = value;
  f.context.bbbLoadNewId = () => "";
  vm.runInContext('bbbEntryRequestId = "original-request"', f.context);
  f.setResponse({ data: 4, error: null, status: 200 });
  await f.element("bbbLoadEntryForm").listeners.submit({ preventDefault() {} });
  assert.equal(f.element("bbbEntryStatus").textContent, "Load 4 saved. Reload before submitting another load.");
  assert.equal(f.element("bbbEntrySave").disabled, true);
});

test("Load Log IDs remain UUIDs when randomUUID is unavailable", async () => {
  const source = await readFile(new URL("../bbb-load-portal.js", import.meta.url), "utf8");
  const helper = source.slice(source.indexOf("function bbbLoadNewId()"), source.indexOf("function canLeaveBbbLoadForm()"));
  const messages = [];
  const context = vm.createContext({
    crypto: { getRandomValues(bytes) { bytes.fill(255); return bytes; } },
    showToast: message => messages.push(message),
  });
  vm.runInContext(helper, context);
  assert.equal(vm.runInContext("bbbLoadNewId()", context), "ffffffff-ffff-4fff-bfff-ffffffffffff");
  delete context.crypto;
  assert.equal(vm.runInContext("bbbLoadNewId()", context), "");
  assert.match(messages[0], /Secure ID generation is unavailable/);
});

test("account password validation counts UTF-8 bytes and characters", async () => {
  const source = await readFile(new URL("../bbb-load-portal.js", import.meta.url), "utf8");
  const helper = source.slice(source.indexOf("function bbbLoadPasswordValid("), source.indexOf('$("bbbLoadCreateAdmin")'));
  const context = vm.createContext({ TextEncoder });
  vm.runInContext(helper, context);
  for (const [password, allowed] of [
    ["a".repeat(12), true], ["a".repeat(72), true], ["a".repeat(73), false],
    ["€".repeat(24), true], ["€".repeat(25), false], ["😀".repeat(6), false],
  ]) {
    context.password = password;
    assert.equal(vm.runInContext("bbbLoadPasswordValid(password)", context), allowed);
  }
});
