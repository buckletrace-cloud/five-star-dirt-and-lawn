import { randomBytes, randomUUID } from "node:crypto";
import { hashGroundPin } from "./ground-breakers-login.mjs";

const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const usernamePattern = /^[a-z0-9._-]{3,32}$/;
const loadRoles = ["truck_driver", "operator", "laborer"];
const archiveKinds = ["material", "property", "crew"];
const isLoadRole = role => loadRoles.includes(role);
const roleForPosition = position => position.toLowerCase().replaceAll(" ", "_");
const emailPattern = /^[a-zA-Z0-9.!#$%&'*+/=?^_`{|}~-]+@[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?(?:\.[a-zA-Z0-9](?:[a-zA-Z0-9-]{0,61}[a-zA-Z0-9])?)*$/;
const segmenter = typeof Intl.Segmenter === "function" ? new Intl.Segmenter(undefined, { granularity: "grapheme" }) : null;
const reply = (status, data) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });
const manager = role => ["owner", "foreman", "admin"].includes(role);
const noExtra = (obj, keys) => obj && typeof obj === "object" && !Array.isArray(obj) &&
  Object.keys(obj).every(key => keys.includes(key));
const validUnicode = value => !/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]|\u0000/u.test(value);

function pid(value) {
  if (!segmenter || typeof value !== "string" || !validUnicode(value) || Buffer.byteLength(value) > 4096 ||
      [...segmenter.segment(value)].length < 1 || [...segmenter.segment(value)].length > 10) throw new Error("Invalid PID.");
  return value;
}
function text(value, max, required = false) {
  if (typeof value !== "string" || value.length > max || !validUnicode(value)) throw new Error("Invalid text.");
  const result = value.trim();
  if (required && !result) throw new Error("Required text missing.");
  return result;
}
function email(value) {
  const result = text(value, 254);
  if (result && !emailPattern.test(result)) throw new Error("Invalid email.");
  return result;
}
function parseId(value) {
  if (value !== null && (typeof value !== "string" || !idPattern.test(value))) throw new Error("Invalid identifier.");
  return value;
}
function parsePid(value) {
  if (!noExtra(value, ["id", "pid", "company", "contact", "phone", "email", "comments"])) throw new Error("Invalid PID.");
  const comments = text(value.comments, 10000);
  if (comments && comments.split(/\s+/u).length > 250) throw new Error("Too many words.");
  return { id: parseId(value.id), pid: pid(value.pid), company: text(value.company, 200, true),
    contact: text(value.contact, 200), phone: text(value.phone, 100), email: email(value.email), comments };
}
function parseProperty(value) {
  if (!noExtra(value, ["id", "pid", "category", "status", "owner", "phone", "email", "address", "notes"])) throw new Error("Invalid property.");
  if (!["Haul", "Construction", "SOD", "EPA", "Space-Force"].includes(value.category) ||
      !["Active", "Inactive", "Not set"].includes(value.status)) throw new Error("Invalid category or status.");
  return { id: parseId(value.id), pid: pid(value.pid), category: value.category, status: value.status,
    owner: text(value.owner, 200, true), phone: text(value.phone, 100, true),
    email: email(value.email), address: text(value.address, 500, true), notes: text(value.notes, 10000) };
}
function validDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith("0000")) return false;
  const parsed = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
function validLocalTime(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d$/.test(value) && validDate(value.slice(0, 10));
}
const loadFormFields = ["material", "pickup", "dropoff", "in_weight", "exit_weight"];
const validWeight = value => value === null || (Number.isInteger(value) && value >= 0 && value <= 999999);
// Optional fields may be null; the database requires whichever ones managers have checked in Driver Form.
function parseLoad(value) {
  if (!noExtra(value, ["id", "property_id", "material_id", "load_date", "pickup", "dropoff", "in_weight", "exit_weight"]) ||
      !idPattern.test(value.id || "") || !idPattern.test(value.property_id || "") ||
      (value.material_id != null && !idPattern.test(value.material_id)) || !validDate(value.load_date) ||
      (value.pickup != null && !validLocalTime(value.pickup)) || (value.dropoff != null && !validLocalTime(value.dropoff)) ||
      !validWeight(value.in_weight ?? null) || !validWeight(value.exit_weight ?? null)) throw new Error("Invalid load.");
  return { id: value.id, property_id: value.property_id, material_id: value.material_id ?? null, load_date: value.load_date,
    pickup: value.pickup ?? null, dropoff: value.dropoff ?? null, in_weight: value.in_weight ?? null, exit_weight: value.exit_weight ?? null };
}
function parseCustomer(value) {
  if (!noExtra(value, ["id", "source_request_id", "name", "phone", "email", "address", "pid", "notes"])) throw new Error("Invalid customer.");
  const id = parseId(value.id ?? null), source = parseId(value.source_request_id ?? null);
  if (id && source) throw new Error("Invalid customer.");
  const pidText = text(value.pid ?? "", 4096);
  if (pidText && (!segmenter || [...segmenter.segment(pidText)].length > 10)) throw new Error("Invalid PID.");
  const notes = text(value.notes ?? "", 10000);
  return { id, source_request_id: source, name: text(value.name, 200, true), phone: text(value.phone ?? "", 100),
    email: email(value.email ?? ""), address: text(value.address ?? "", 500), pid: pidText, notes };
}
const equipmentStatuses = ["Available", "In Use", "Down for Repair", "Retired"];
const workOrderStatuses = ["Open", "In-Progress", "Closed"];
function parseEquipment(value) {
  if (!noExtra(value, ["id", "unit", "type", "make", "model", "year", "serial", "status", "notes"]) ||
      !equipmentStatuses.includes(value.status ?? "Available") ||
      (value.year != null && (!Number.isInteger(value.year) || value.year < 1900 || value.year > 2100))) throw new Error("Invalid equipment.");
  return { id: parseId(value.id ?? null), unit: text(value.unit ?? "", 60), type: text(value.type, 100, true),
    make: text(value.make ?? "", 100), model: text(value.model ?? "", 100), year: value.year ?? null,
    serial: text(value.serial ?? "", 100), status: value.status ?? "Available", notes: text(value.notes ?? "", 10000) };
}
function idList(value) {
  if (!Array.isArray(value) || value.length > 100 || value.some(id => typeof id !== "string" || !idPattern.test(id))) throw new Error("Invalid list.");
  return [...new Set(value)];
}
function parseWorkOrder(value) {
  if (!noExtra(value, ["id", "status", "customer_id", "customer_name", "customer_phone", "customer_email", "address", "pid",
      "work", "notes", "scheduled_date", "equipment_ids", "crew_ids", "quote_amount"]) || !workOrderStatuses.includes(value.status ?? "Open") ||
      (value.quote_amount != null && (typeof value.quote_amount !== "number" || !Number.isFinite(value.quote_amount) ||
        value.quote_amount < 0 || value.quote_amount > 99999999.99 || Math.round(value.quote_amount * 100) !== Number((value.quote_amount * 100).toFixed(6)))) ||
      (value.scheduled_date != null && value.scheduled_date !== "" && !validDate(value.scheduled_date))) throw new Error("Invalid work order.");
  const pidText = text(value.pid ?? "", 4096);
  if (pidText && (!segmenter || [...segmenter.segment(pidText)].length > 10)) throw new Error("Invalid PID.");
  return { id: parseId(value.id ?? null), status: value.status ?? "Open", customer_id: parseId(value.customer_id ?? null),
    customer_name: text(value.customer_name ?? "", 200), customer_phone: text(value.customer_phone ?? "", 100),
    customer_email: email(value.customer_email ?? ""), address: text(value.address ?? "", 500), pid: pidText,
    work: text(value.work, 10000, true), notes: text(value.notes ?? "", 10000), scheduled_date: value.scheduled_date || null,
    equipment_ids: idList(value.equipment_ids ?? []), crew_ids: idList(value.crew_ids ?? []), quote_amount: value.quote_amount ?? null };
}
function parseLoadForm(value) {
  if (!value || Array.isArray(value) || Object.keys(value).sort().join(",") !== [...loadFormFields].sort().join(",") ||
      loadFormFields.some(key => typeof value[key] !== "boolean")) throw new Error("Invalid load form settings.");
  return Object.fromEntries(loadFormFields.map(key => [key, value[key]]));
}
function parseMaterial(value) {
  if (!noExtra(value, ["name"]) || typeof value.name !== "string" || !validUnicode(value.name)) {
    throw new Error("Invalid material.");
  }
  const name = value.name.trim();
  if (!name || name.length > 100 || /[\u0000-\u001f\u007f]/.test(name)) throw new Error("Invalid material.");
  return name;
}
function parseCrew(value) {
  if (!noExtra(value, ["id", "first_name", "last_name", "truck", "dot", "phone", "company", "position", "driver_user_id"]) ||
      !["Foreman", "Admin", "Truck Driver", "Operator", "Laborer"].includes(value.position)) throw new Error("Invalid crew profile.");
  const parsed = { id: parseId(value.id), first_name: text(value.first_name, 100, true), last_name: text(value.last_name, 100, true),
    truck: text(value.truck, 60), dot: text(value.dot, 60), phone: text(value.phone, 100), company: text(value.company, 200),
    position: value.position, driver_user_id: parseId(value.driver_user_id) };
  if (parsed.driver_user_id && (!["Truck Driver", "Operator", "Laborer"].includes(parsed.position) || !parsed.truck)) {
    throw new Error("Invalid driver assignment.");
  }
  return parsed;
}
async function readJson(request) {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "") || !request.body) throw new Error("Invalid body.");
  const reader = request.body.getReader(), chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 32768) { await reader.cancel(); throw new Error("Body too large."); }
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } finally { reader.releaseLock(); }
}

export async function handleGroundStaffRoute(request, deps = {}) {
  if (deps.enabled !== true || typeof deps.verifyIdentity !== "function" || !deps.staff) {
    return reply(503, { error: "Staff service is not configured." });
  }
  const match = /^Bearer ([^\s]{1,8192})$/.exec(request.headers.get("authorization") || "");
  if (!match) return reply(401, { error: "Sign-in required." });
  let identity;
  try { identity = await deps.verifyIdentity(match[1]); }
  catch { console.error("Ground Breakers staff identity unavailable."); return reply(503, { error: "Sign-in verification is unavailable." }); }
  if (!identity || identity.verified !== true || identity.company !== "ground-breakers" ||
      !idPattern.test(identity.id || "") || !["owner", "foreman", "admin", ...loadRoles].includes(identity.role)) {
    return reply(403, { error: "Access denied." });
  }
  const path = new URL(request.url).pathname;
  const loadMatch = /^\/staff\/loads\/([0-9a-f-]{36})$/i.exec(path);
  if (request.method === "GET" && path === "/staff/archive") {
    if (!manager(identity.role)) return reply(403, { error: "Access denied." });
    const params = new URL(request.url).searchParams;
    const kinds = params.getAll("kind"), archivedValues = params.getAll("archived");
    const offsets = params.getAll("offset"), rawOffset = offsets[0] || "0";
    if (kinds.length !== 1 || !archiveKinds.includes(kinds[0]) || archivedValues.length !== 1 ||
        !["true", "false"].includes(archivedValues[0]) || offsets.length > 1 ||
        !/^(?:0|[1-9]\d{0,6})$/.test(rawOffset) ||
        [...params.keys()].some(key => !["kind", "archived", "offset"].includes(key))) {
      return reply(400, { error: "Select an archive type." });
    }
    try {
      const offset = Number(rawOffset);
      const records = await deps.staff.archived(match[1], identity.id, kinds[0], archivedValues[0] === "true", offset);
      if (!Array.isArray(records) || records.length > 101 || records.some(record =>
        !record || !idPattern.test(record.id || "") || typeof record.label !== "string" ||
        record.label.length > 1000 || typeof record.version !== "string" || !/^[0-9]{1,10}$/.test(record.version))) {
        throw new Error("Invalid archived records.");
      }
      return reply(200, { records: records.slice(0, 100), nextOffset: records.length > 100 ? offset + 100 : null });
    } catch {
      console.error("Ground Breakers archive list unavailable.");
      return reply(503, { error: "Could not load archived records." });
    }
  }
  if (path === "/staff/load-form") {
    try {
      if (request.method === "GET") {
        const settings = await deps.staff.loadForm(match[1]);
        if (!settings || loadFormFields.some(key => typeof settings[key] !== "boolean")) throw new Error("Invalid settings.");
        return reply(200, { settings: Object.fromEntries(loadFormFields.map(key => [key, settings[key]])) });
      }
      if (request.method !== "POST") return reply(404, { error: "Not found." });
      if (!manager(identity.role)) return reply(403, { error: "Access denied." });
      let settings;
      try { settings = parseLoadForm(await readJson(request)); }
      catch { return reply(400, { error: "Invalid driver form settings." }); }
      const result = await deps.staff.saveLoadForm(identity.id, settings);
      if (result?.error === "denied") return reply(403, { error: "Access denied." });
      if (result?.ok !== true) throw new Error("Invalid settings result.");
      return reply(200, { settings });
    } catch {
      console.error("Ground Breakers driver form settings unavailable.");
      return reply(503, { error: "Driver form settings are temporarily unavailable." });
    }
  }
  if (!loadMatch && !["/staff/me", "/staff/destinations", "/staff/materials", "/staff/assignment", "/staff/loads", "/staff/today-loads"].includes(path) &&
      !manager(identity.role)) return reply(403, { error: "Access denied." });
  try {
    if (request.method === "GET" && path === "/staff/me") return reply(200, { id: identity.id, role: identity.role });
    if (request.method === "GET" && loadMatch) {
      if (!isLoadRole(identity.role) || !idPattern.test(loadMatch[1])) return reply(403, { error: "Access denied." });
      const load = await deps.staff.load(match[1], loadMatch[1]);
      if (load) return reply(200, { load });
      if (typeof deps.staff.deletedLoad !== "function") throw new Error("Deleted load lookup unavailable.");
      const deleted = await deps.staff.deletedLoad(match[1], loadMatch[1]);
      if (typeof deleted !== "boolean") throw new Error("Invalid deleted load result.");
      return reply(200, { load: null, deleted });
    }
    if (request.method === "GET" && path === "/staff/report") {
      const params = new URL(request.url).searchParams;
      if ([...params.keys()].some(key => key !== "load_date") || params.getAll("load_date").length > 1 ||
          (params.has("load_date") && !validDate(params.get("load_date")))) return reply(400, { error: "Invalid report filter." });
      const result = await deps.staff.report(match[1], params.get("load_date"));
      if (result?.error === "too_large") return reply(422, { error: "Report exceeds 10,000 loads. Choose a date." });
      if (!Array.isArray(result) || result.length > 10000) throw new Error("Invalid report result.");
      return reply(200, { loads: result });
    }
    const lists = { "/staff/destinations": "destinations", "/staff/materials": "materials", "/staff/available-drivers": "availableDrivers",
      "/staff/pids": "pids", "/staff/properties": "properties", "/staff/crew": "crew", "/staff/customers": "customers",
      "/staff/equipment": "equipment", "/staff/work-orders": "workOrders" };
    if (request.method === "GET" && Object.hasOwn(lists, path)) {
      const params = new URL(request.url).searchParams;
      if ([...params.keys()].some(key => key !== "offset") || params.getAll("offset").length > 1 ||
          !/^(?:0|[1-9]\d{0,6})$/.test(params.get("offset") || "0")) return reply(400, { error: "Invalid list filter." });
      const offset = Number(params.get("offset") || "0"), field = lists[path];
      const rows = await deps.staff[field](match[1], offset);
      if (!Array.isArray(rows) || rows.length > 101) throw new Error("Invalid list result.");
      return reply(200, { [field]: rows.slice(0, 100), nextOffset: rows.length > 100 ? offset + 100 : null });
    }
    if (request.method === "GET" && path === "/staff/assignment") {
      if (!isLoadRole(identity.role)) return reply(403, { error: "Access denied." });
      return reply(200, { assignment: await deps.staff.assignment(match[1], identity.id) });
    }
    if (request.method === "GET" && path === "/staff/today-loads") {
      if (!isLoadRole(identity.role)) return reply(403, { error: "Access denied." });
      if (!deps.timeZoneConfigured) return reply(503, { error: "Operating timezone is not configured." });
      const params = new URL(request.url).searchParams;
      if ([...params.keys()].some(key => key !== "offset") || params.getAll("offset").length > 1 ||
          !/^(?:0|[1-9]\d{0,6})$/.test(params.get("offset") || "0")) return reply(400, { error: "Invalid load filter." });
      const offset = Number(params.get("offset") || "0");
      const rows = await deps.staff.todayLoads(match[1], offset);
      if (!Array.isArray(rows) || rows.length > 101) throw new Error("Invalid load result.");
      return reply(200, { loads: rows.slice(0, 100), nextOffset: rows.length > 100 ? offset + 100 : null });
    }
    if (request.method === "GET" && path === "/staff/loads") {
      const params = new URL(request.url).searchParams;
      if ([...params.keys()].some(key => !["load_date", "offset"].includes(key)) ||
          params.getAll("load_date").length > 1 || params.getAll("offset").length > 1) return reply(400, { error: "Invalid load filter." });
      const date = params.get("load_date"), rawOffset = params.get("offset") || "0";
      if ((date !== null && !validDate(date)) || !/^(?:0|[1-9]\d{0,6})$/.test(rawOffset)) return reply(400, { error: "Invalid load filter." });
      const offset = Number(rawOffset);
      const rows = await deps.staff.loads(match[1], date, offset);
      if (!Array.isArray(rows) || rows.length > 101) throw new Error("Invalid load result.");
      return reply(200, { loads: rows.slice(0, 100), nextOffset: rows.length > 100 ? offset + 100 : null });
    }
    if (request.method === "POST" && path === "/staff/archive") {
      if (!manager(identity.role)) return reply(403, { error: "Access denied." });
      let payload;
      try {
        payload = await readJson(request);
        if (!payload || Array.isArray(payload) || Object.keys(payload).sort().join(",") !== "archived,id,kind,version" ||
            typeof payload.archived !== "boolean" || !archiveKinds.includes(payload.kind) ||
            !idPattern.test(payload.id || "") || typeof payload.version !== "string" ||
            !/^[0-9]{1,10}$/.test(payload.version)) throw new Error("Invalid archive request.");
      } catch { return reply(400, { error: "Invalid archive request." }); }
      const result = await deps.staff.setArchived(identity.id, payload.kind, payload.id, payload.version, payload.archived);
      if (result?.error === "denied") return reply(403, { error: "Access denied." });
      if (result?.error === "conflict") return reply(409, { error: "The record changed. Refresh and try again." });
      if (result?.error === "missing") return reply(404, { error: "Record not found." });
      if (!["archived", "restored"].includes(result?.status)) throw new Error("Invalid archive result.");
      return reply(200, { status: result.status });
    }
    if (request.method === "POST" && path === "/staff/crew-status") {
      if (!manager(identity.role)) return reply(403, { error: "Access denied." });
      let payload;
      try {
        payload = await readJson(request);
        if (!payload || Array.isArray(payload) || Object.keys(payload).sort().join(",") !== "id,status" ||
            !idPattern.test(payload.id || "") || !["Active", "Inactive"].includes(payload.status)) throw new Error("Invalid status request.");
      } catch { return reply(400, { error: "Invalid crew status request." }); }
      const result = await deps.staff.setCrewStatus(identity.id, payload.id, payload.status);
      if (result?.error === "denied") return reply(403, { error: "Access denied." });
      if (result?.error === "missing") return reply(404, { error: "Crew profile not found." });
      if (result?.error === "archived") return reply(409, { error: "Restore the crew profile before changing its status." });
      if (!["active", "inactive"].includes(result?.status)) throw new Error("Invalid crew status result.");
      return reply(200, { status: result.status === "active" ? "Active" : "Inactive" });
    }
    const managerSaves = { "/staff/equipment": [parseEquipment, "saveEquipment"], "/staff/work-orders": [parseWorkOrder, "saveWorkOrder"] };
    if (request.method === "POST" && Object.hasOwn(managerSaves, path)) {
      const [parse, method] = managerSaves[path];
      let data;
      try { data = parse(await readJson(request)); }
      catch { return reply(400, { error: "Check the details and try again." }); }
      const saved = await deps.staff[method](identity.id, data);
      if (saved?.error === "denied") return reply(403, { error: "Access denied." });
      if (saved?.error === "missing") return reply(404, { error: "A linked record was not found. Refresh and try again." });
      if (saved?.error === "invalid") return reply(400, { error: "Check the details and try again." });
      if (!saved || !idPattern.test(saved.id || "")) throw new Error("Invalid save result.");
      return reply(200, { id: saved.id });
    }
    if (request.method === "POST" && path === "/staff/work-orders/status") {
      let payload;
      try {
        payload = await readJson(request);
        if (!payload || Array.isArray(payload) || Object.keys(payload).sort().join(",") !== "id,status" ||
            !idPattern.test(payload.id || "") || !workOrderStatuses.includes(payload.status)) throw new Error("Invalid status.");
      } catch { return reply(400, { error: "Invalid work order status." }); }
      const result = await deps.staff.setWorkOrderStatus(identity.id, payload.id, payload.status);
      if (result?.error === "denied") return reply(403, { error: "Access denied." });
      if (result?.error === "missing") return reply(404, { error: "Work order not found." });
      if (!workOrderStatuses.includes(result?.status)) throw new Error("Invalid status result.");
      return reply(200, { status: result.status });
    }
    if (request.method === "POST" && path === "/staff/customers") {
      let data;
      try { data = parseCustomer(await readJson(request)); }
      catch { return reply(400, { error: "Check the customer details. A name is required and PID is up to 10 characters." }); }
      const saved = await deps.staff.saveCustomer(identity.id, data);
      if (saved?.error === "denied") return reply(403, { error: "Access denied." });
      if (saved?.error === "conflict") return reply(409, { error: "This message or quote is already a customer." });
      if (saved?.error === "missing") return reply(404, { error: "Customer, message or quote not found." });
      if (saved?.error === "invalid") return reply(400, { error: "Check the customer details." });
      if (!saved || !idPattern.test(saved.id || "")) throw new Error("Invalid customer result.");
      return reply(200, { id: saved.id });
    }
    if (request.method !== "POST" || !["/staff/pids", "/staff/properties", "/staff/pid-property", "/staff/loads", "/staff/materials", "/staff/crew", "/staff/crew-login"].includes(path)) {
      return reply(404, { error: "Not found." });
    }
    // The owner can create or change any crew sign-in; an admin can only create a new one (never change it afterwards).
    if (path === "/staff/crew-login" && !["owner", "admin"].includes(identity.role)) return reply(403, { error: "Access denied." });
    if (path === "/staff/loads" && !isLoadRole(identity.role)) return reply(403, { error: "Access denied." });
    if (path === "/staff/materials" && !["owner", "foreman"].includes(identity.role)) return reply(403, { error: "Access denied." });
    let payload, data;
    try {
      payload = await readJson(request);
      if (path === "/staff/pids") data = parsePid(payload);
      if (path === "/staff/properties") data = parseProperty(payload);
      if (path === "/staff/loads") data = parseLoad(payload);
      if (path === "/staff/materials") data = parseMaterial(payload);
      if (path === "/staff/crew") data = parseCrew(payload);
      if (path === "/staff/crew-login") {
        if (!noExtra(payload, ["profile_id", "username", "pin"]) || !idPattern.test(payload.profile_id || "") ||
            typeof payload.username !== "string" || !usernamePattern.test(payload.username.trim().toLowerCase()) ||
            (payload.pin !== undefined && payload.pin !== "" && (typeof payload.pin !== "string" || !/^\d{4}$/.test(payload.pin)))) {
          throw new Error("Invalid crew login.");
        }
        data = { profile_id: payload.profile_id, username: payload.username.trim().toLowerCase(),
          pin: payload.pin || "" };
      }
      if (path === "/staff/pid-property") {
        if (!noExtra(payload, ["pid", "property"])) throw new Error("Invalid request.");
        data = { pid: parsePid(payload.pid), property: parseProperty(payload.property) };
        if (data.property.id !== null || data.pid.pid !== data.property.pid) throw new Error("Invalid association.");
      }
    } catch { return reply(400, { error: "Invalid staff request details." }); }
    const saved = path === "/staff/crew-login" ? await deps.staff.provisionCrewLogin(identity.id, data, identity.role)
      : path === "/staff/loads" ? await deps.staff.submitLoad(match[1], data)
      : path === "/staff/materials" ? await deps.staff.saveMaterial(identity.id, data)
      : await deps.staff.save(identity.id, path, data);
    if (saved?.error === "denied") return reply(403, { error: "Access denied." });
    if (saved?.error === "conflict") return reply(409, { error: "Record or identifier is already in use." });
    if (saved?.error === "missing") return reply(404, { error: "Requested record is unavailable." });
    if (saved?.error === "invalid") return reply(400, { error: "Invalid staff request details." });
    if (saved?.error === "suspend") return reply(409, { error: "Suspend the existing driver's access before unlinking." });
    if (saved?.error === "inactive") return reply(409, { error: "Set the crew member Active before changing their sign-in." });
    if (saved?.error === "incomplete") return reply(422, { error: "The driver form changed. Reload the form and fill in every field." });
    if (!saved || typeof saved.id !== "string" || !idPattern.test(saved.id)) throw new Error("Invalid persistence result.");
    return reply(200, path === "/staff/crew-login" ? { id: saved.id, username: saved.username } : { id: saved.id });
  } catch {
    console.error("Ground Breakers staff operation unavailable.");
    return reply(503, { error: "Staff operation is temporarily unavailable." });
  }
}

export function groundStaffDependencies({ enabled, projectUrl, anonKey, serviceKey, pinPepper, createClient, timeZone } = {}) {
  if (enabled !== true || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(projectUrl || "") ||
      typeof anonKey !== "string" || !anonKey.trim() || typeof serviceKey !== "string" || !serviceKey.trim() ||
      typeof pinPepper !== "string" || pinPepper.length < 32 ||
      typeof createClient !== "function" || !segmenter) return { enabled: false };
  const authOptions = { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false };
  let timeZoneConfigured = false;
  if (typeof timeZone === "string" && timeZone.length > 0 && timeZone.length <= 100) {
    try { new Intl.DateTimeFormat("en", { timeZone }); timeZoneConfigured = true; }
    catch { throw new Error("Invalid Ground Breakers operating timezone."); }
  }
  const userClient = token => createClient(projectUrl, anonKey, { auth: authOptions, global: { headers: { Authorization: `Bearer ${token}` } } });
  const serviceClient = () => createClient(projectUrl, serviceKey, { auth: authOptions });
  const list = async (token, table, columns, offset) => {
    const result = await userClient(token).from(table).select(columns).order("id", { ascending: true }).range(offset, offset + 100);
    if (result.error || !Array.isArray(result.data)) throw new Error("Staff lookup unavailable.");
    return result.data;
  };
  return {
    enabled: true, timeZoneConfigured,
    async verifyIdentity(token) {
      const client = userClient(token), user = await client.auth.getUser(token);
      if (user.error) {
        if (user.error.status === 401 || user.error.status === 403) return null;
        throw new Error("Identity provider unavailable.");
      }
      if (!user.data?.user?.id) return null;
      const role = await client.rpc("ground_breakers_staff_role");
      if (role.error) throw new Error("Staff membership unavailable.");
      if (!["owner", "foreman", "admin", ...loadRoles].includes(role.data)) return null;
      return { verified: true, company: "ground-breakers", id: user.data.user.id, role: role.data };
    },
    staff: {
      pids: (token, offset) => list(token, "ground_breakers_pids", "id,pid,company,contact,phone,email,comments", offset),
      properties: (token, offset) => list(token, "ground_breakers_properties", "id,pid_id,category,status,owner,phone,email,address,notes,ground_breakers_pids(pid)", offset),
      materials: (token, offset) => list(token, "ground_breakers_materials", "id,name", offset),
      async archived(token, actor, kind, archived, offset) {
        const result = await serviceClient().rpc("ground_breakers_archive_item_list", {
          p_actor: actor, p_kind: kind, p_archived: archived, p_offset: offset
        });
        if (result.error || !Array.isArray(result.data)) throw new Error("Archive list unavailable.");
        return result.data.map(({ id, label, version }) => ({ id, label, version }));
      },
      async setArchived(actor, kind, id, version, archived) {
        const result = await serviceClient().rpc("ground_breakers_set_item_archived", {
          p_actor: actor, p_kind: kind, p_id: id, p_version: version, p_archived: archived
        });
        if (result.error) {
          if (result.error.code === "42501") return { error: "denied" };
          if (result.error.code === "40001") return { error: "conflict" };
          if (result.error.code === "P0002") return { error: "missing" };
          throw new Error("Archive update unavailable.");
        }
        return { status: result.data };
      },
      customers: (token, offset) => list(token, "ground_breakers_customers",
        "id,name,phone,email,address,pid,notes,source_request_id,source_kind,created_at", offset),
      equipment: (token, offset) => list(token, "ground_breakers_equipment",
        "id,unit,type,make,model,year,serial,status,notes,created_at", offset),
      async workOrders(token, offset) {
        const rows = await list(token, "ground_breakers_work_orders",
          "id,number,invoice_number,quote_amount,status,customer_id,customer_name,customer_phone,customer_email,address,pid,work,notes,scheduled_date,created_at,closed_at," +
          "ground_breakers_work_order_equipment(equipment_id),ground_breakers_work_order_crew(crew_id)", offset);
        return rows.map(({ ground_breakers_work_order_equipment: equipment = [], ground_breakers_work_order_crew: crewRows = [], ...row }) =>
          ({ ...row, equipment_ids: equipment.map(item => item.equipment_id), crew_ids: crewRows.map(item => item.crew_id) }));
      },
      async saveEquipment(actor, value) {
        const result = await serviceClient().rpc("ground_breakers_save_equipment", {
          p_actor: actor, p_id: value.id, p_unit: value.unit, p_type: value.type, p_make: value.make, p_model: value.model,
          p_year: value.year, p_serial: value.serial, p_status: value.status, p_notes: value.notes
        });
        if (result.error) {
          const error = { "42501": "denied", "P0002": "missing", "23514": "invalid" }[result.error.code];
          if (error) return { error };
          throw new Error("Equipment persistence unavailable.");
        }
        return { id: result.data };
      },
      async saveWorkOrder(actor, value) {
        const result = await serviceClient().rpc("ground_breakers_save_work_order", {
          p_actor: actor, p_id: value.id, p_status: value.status, p_customer: value.customer_id,
          p_customer_name: value.customer_name, p_customer_phone: value.customer_phone, p_customer_email: value.customer_email,
          p_address: value.address, p_pid: value.pid, p_work: value.work, p_notes: value.notes, p_scheduled: value.scheduled_date,
          p_equipment: value.equipment_ids, p_crew: value.crew_ids, p_quote: value.quote_amount
        });
        if (result.error) {
          const error = { "42501": "denied", "P0002": "missing", "23503": "missing", "23514": "invalid" }[result.error.code];
          if (error) return { error };
          throw new Error("Work order persistence unavailable.");
        }
        return { id: result.data };
      },
      async setWorkOrderStatus(actor, id, status) {
        const result = await serviceClient().rpc("ground_breakers_set_work_order_status", { p_actor: actor, p_id: id, p_status: status });
        if (result.error) {
          const error = { "42501": "denied", "P0002": "missing" }[result.error.code];
          if (error) return { error };
          throw new Error("Work order status unavailable.");
        }
        return { status: result.data };
      },
      async saveCustomer(actor, value) {
        const result = await serviceClient().rpc("ground_breakers_save_customer", {
          p_actor: actor, p_id: value.id, p_source_request: value.source_request_id, p_name: value.name, p_phone: value.phone,
          p_email: value.email, p_address: value.address, p_pid: value.pid, p_notes: value.notes
        });
        if (result.error) {
          const error = { "42501": "denied", "23505": "conflict", "P0002": "missing", "22023": "invalid", "23514": "invalid" }[result.error.code];
          if (error) return { error };
          throw new Error("Customer persistence unavailable.");
        }
        return { id: result.data };
      },
      async loadForm(token) {
        const result = await userClient(token).from("ground_breakers_load_form_settings")
          .select("material,pickup,dropoff,in_weight,exit_weight").maybeSingle();
        if (result.error || !result.data) throw new Error("Driver form settings unavailable.");
        return result.data;
      },
      async saveLoadForm(actor, settings) {
        const result = await serviceClient().rpc("ground_breakers_save_load_form_settings", {
          p_actor: actor, p_material: settings.material, p_pickup: settings.pickup, p_dropoff: settings.dropoff,
          p_in_weight: settings.in_weight, p_exit_weight: settings.exit_weight
        });
        if (result.error) {
          if (result.error.code === "42501") return { error: "denied" };
          throw new Error("Driver form settings update unavailable.");
        }
        return { ok: true };
      },
      async setCrewStatus(actor, id, status) {
        const result = await serviceClient().rpc("ground_breakers_set_crew_status", { p_actor: actor, p_id: id, p_status: status });
        if (result.error) {
          if (result.error.code === "42501") return { error: "denied" };
          if (result.error.code === "P0002") return { error: "missing" };
          if (result.error.code === "55000") return { error: "archived" };
          throw new Error("Crew status update unavailable.");
        }
        return { status: result.data };
      },
      async crew(token, offset) {
        const rows = await list(token, "ground_breakers_crew",
          "id,first_name,last_name,truck,dot,phone,company,position,driver_user_id,status", offset);
        if (!rows.length) return rows;
        // Signed-in users cannot read login names, so they are looked up server-side for the visible profiles only.
        const logins = await serviceClient().from("ground_breakers_login_names")
          .select("crew_id,username").in("crew_id", rows.map(row => row.id));
        if (logins.error || !Array.isArray(logins.data)) throw new Error("Crew logins unavailable.");
        const names = new Map(logins.data.map(login => [login.crew_id, login.username]));
        return rows.map(row => ({ ...row, login_username: names.get(row.id) || "" }));
      },
      async availableDrivers(token, offset) {
        const result = await userClient(token).rpc("ground_breakers_available_drivers")
          .order("username").range(offset, offset + 100);
        if (result.error || !Array.isArray(result.data)) throw new Error("Driver accounts unavailable.");
        return result.data;
      },
      async saveMaterial(user, name) {
        const result = await serviceClient().rpc("ground_breakers_save_material", {
          p_user: user, p_name: name, p_key: name.normalize("NFC").toLowerCase()
        });
        if (result.error) {
          if (result.error.code === "23505") return { error: "conflict" };
          if (result.error.code === "42501") return { error: "denied" };
          if (result.error.code === "23514") return { error: "invalid" };
          throw new Error("Material persistence unavailable.");
        }
        return { id: result.data };
      },
      async assignment(token, id) {
        const result = await userClient(token).from("ground_breakers_driver_assignments")
          .select("driver_name,truck").eq("user_id", id).maybeSingle();
        if (result.error) throw new Error("Driver assignment unavailable.");
        return result.data;
      },
      async loads(token, date, offset) {
        let query = userClient(token).from("ground_breakers_loads")
          .select("id,driver_id,driver_name,truck,property_id,pid,material_id,material,load_date,pickup_local,dropoff_local,in_weight,exit_weight,amount_hauled,submitted_at")
          .order("submitted_at", { ascending: true }).order("id", { ascending: true }).range(offset, offset + 100);
        if (date) query = query.eq("load_date", date);
        const result = await query;
        if (result.error || !Array.isArray(result.data)) throw new Error("Loads unavailable.");
        return result.data;
      },
      async load(token, id) {
        const result = await userClient(token).from("ground_breakers_loads")
          .select("id,pid,truck,material,load_date,pickup_local,dropoff_local,in_weight,exit_weight,amount_hauled,submitted_at")
          .eq("id", id).maybeSingle();
        if (result.error) throw new Error("Load lookup unavailable.");
        return result.data;
      },
      async deletedLoad(token, id) {
        const result = await userClient(token).rpc("ground_breakers_load_was_deleted", { p_id: id });
        if (result.error || typeof result.data !== "boolean") throw new Error("Deleted load lookup unavailable.");
        return result.data;
      },
      async todayLoads(token, offset) {
        if (!timeZoneConfigured) throw new Error("Operating timezone unavailable.");
        const result = await userClient(token).rpc("ground_breakers_today_loads", { p_timezone: timeZone })
          .order("submitted_at", { ascending: true }).order("id", { ascending: true }).range(offset, offset + 100);
        if (result.error || !Array.isArray(result.data)) throw new Error("Today's loads unavailable.");
        return result.data;
      },
      async report(token, date) {
        const result = await userClient(token).rpc("ground_breakers_report_loads", { p_load_date: date });
        if (result.error) {
          if (result.error.code === "54000") return { error: "too_large" };
          throw new Error("Report unavailable.");
        }
        if (!Array.isArray(result.data)) throw new Error("Invalid report.");
        return result.data;
      },
      async submitLoad(token, value) {
        const result = await userClient(token).rpc("ground_breakers_submit_load", {
          p_id: value.id, p_property: value.property_id, p_material: value.material_id,
          p_load_date: value.load_date, p_pickup: value.pickup, p_dropoff: value.dropoff,
          p_in_weight: value.in_weight, p_exit_weight: value.exit_weight
        });
        if (result.error) {
          const error = { "42501": "denied", "23505": "conflict", "P0002": "missing", "22023": "incomplete" }[result.error.code];
          if (error) return { error };
          throw new Error("Load persistence unavailable.");
        }
        return { id: result.data };
      },
      async destinations(token, offset) {
        const result = await userClient(token).rpc("ground_breakers_active_destinations")
          .order("id", { ascending: true }).range(offset, offset + 100);
        if (result.error || !Array.isArray(result.data)) throw new Error("Destinations unavailable.");
        return result.data;
      },
      async save(user, path, value) {
        if (path === "/staff/crew") {
          const result = await serviceClient().rpc("ground_breakers_save_crew", {
            p_user: user, p_id: value.id, p_first: value.first_name, p_last: value.last_name,
            p_truck: value.truck, p_dot: value.dot, p_phone: value.phone, p_company: value.company,
            p_position: value.position, p_driver: value.driver_user_id
          });
          if (result.error) {
            const error = { "42501": "denied", "23505": "conflict", "P0002": "missing", "22023": "invalid", "55000": "suspend" }[result.error.code];
            if (error) return { error };
            throw new Error("Crew persistence unavailable.");
          }
          return { id: result.data };
        }
        const pidData = path === "/staff/pid-property" ? value.pid : path === "/staff/pids" ? value : null;
        const property = path === "/staff/pid-property" ? value.property : path === "/staff/properties" ? value : null;
        const args = { p_user: user };
        let rpc;
        if (pidData) Object.assign(args, { p_pid: pidData.pid, p_company: pidData.company,
          p_contact: pidData.contact, p_comments: pidData.comments });
        if (property) Object.assign(args, { p_pid: property.pid, p_category: property.category, p_status: property.status,
          p_owner: property.owner, p_phone: property.phone, p_email: property.email, p_address: property.address, p_notes: property.notes });
        if (pidData && property) {
          rpc = "ground_breakers_save_pid_property";
          Object.assign(args, { p_pid_id: pidData.id, p_pid_phone: pidData.phone, p_pid_email: pidData.email });
        } else if (pidData) {
          rpc = "ground_breakers_save_pid";
          Object.assign(args, { p_id: pidData.id, p_phone: pidData.phone, p_email: pidData.email });
        } else {
          rpc = "ground_breakers_save_property";
          args.p_property = property.id;
        }
        const result = await serviceClient().rpc(rpc, args);
        if (result.error) {
          const error = { "42501": "denied", "23505": "conflict", "P0002": "missing" }[result.error.code];
          if (error) return { error };
          throw new Error("Staff persistence unavailable.");
        }
        return { id: result.data };
      },
      async provisionCrewLogin(actor, value, actorRole) {
        if (!["owner", "admin"].includes(actorRole)) return { error: "denied" };
        const service = serviceClient(), profileResult = await service.from("ground_breakers_crew")
          .select("id,first_name,last_name,truck,dot,phone,company,position,driver_user_id,status")
          .eq("id", value.profile_id).maybeSingle();
        if (profileResult.error) throw new Error("Crew profile lookup unavailable.");
        const profile = profileResult.data;
        if (!profile) return { error: "missing" };
        if (!["Foreman", "Admin", "Truck Driver", "Operator", "Laborer"].includes(profile.position)) return { error: "invalid" };
        const mapped = await service.from("ground_breakers_login_names")
          .select("user_id,username").eq("crew_id", profile.id).maybeSingle();
        if (mapped.error) throw new Error("Crew login lookup unavailable.");
        const existingId = profile.driver_user_id || mapped.data?.user_id || null;
        if (profile.driver_user_id && mapped.data && profile.driver_user_id !== mapped.data.user_id) return { error: "conflict" };
        // Admins may only set a sign-in while creating it, and may not create Foreman (higher-privilege) sign-ins.
        if (actorRole === "admin" && (existingId || profile.position === "Foreman")) return { error: "denied" };
        if (profile.status === "Inactive") return { error: "inactive" };
        if (!existingId && !value.pin) return { error: "invalid" };
        if (value.pin) {
          try { value.credentials = await hashGroundPin(value.pin, pinPepper); }
          catch { return { error: "invalid" }; }
        }
        const role = roleForPosition(profile.position);
        let accountId = existingId;
        let created = false;
        if (!accountId) {
          const createdUser = await service.auth.admin.createUser({
            email: `gb-${randomUUID()}@ground-breakers.invalid`,
            password: randomBytes(32).toString("base64url"),
            email_confirm: true
          });
          if (createdUser.error || !createdUser.data?.user?.id) throw new Error("Crew account creation unavailable.");
          accountId = createdUser.data.user.id;
          created = true;
          const internalEmail = createdUser.data.user.email;
          try {
            const access = await service.from("ground_breakers_staff_access")
              .insert({ user_id: accountId, role, active: true, must_change_password: false });
            if (access.error) throw access.error;
            const login = await service.from("ground_breakers_login_names").insert({
              username: value.username, user_id: accountId, internal_email: internalEmail,
              pin_salt: value.credentials.salt, pin_hash: value.credentials.hash, crew_id: profile.id
            });
            if (login.error) throw login.error;
          } catch (error) {
            const mappingCleanup = await service.from("ground_breakers_login_names").delete().eq("user_id", accountId);
            const accessCleanup = await service.from("ground_breakers_staff_access").delete().eq("user_id", accountId);
            const authCleanup = await service.auth.admin.deleteUser(accountId);
            if (mappingCleanup.error || accessCleanup.error || authCleanup.error) {
              console.error("Ground Breakers crew account rollback failed.");
            }
            if (error?.code === "23505") return { error: "conflict" };
            if (error?.code === "23514" || error?.code === "22023") return { error: "invalid" };
            throw new Error("Crew account provisioning unavailable.");
          }
        } else {
          const membership = await service.from("ground_breakers_staff_access")
            .select("active,role").eq("user_id", accountId).maybeSingle();
          if (membership.error) throw new Error("Crew account lookup unavailable.");
          if (!membership.data || (!membership.data.active && !value.credentials)) return { error: "invalid" };
          const invalidateSession = Boolean(value.credentials) || membership.data.role !== role;
          const updated = await service.rpc("ground_breakers_update_crew_login", {
            p_actor: actor, p_profile: profile.id, p_account: accountId, p_username: value.username,
            p_pin_salt: value.credentials?.salt || null, p_pin_hash: value.credentials?.hash || null
          });
          if (updated.error) {
            if (updated.error.code === "23505") return { error: "conflict" };
            if (updated.error.code === "42501") return { error: "denied" };
            if (updated.error.code === "P0002") return { error: "missing" };
            if (updated.error.code === "22023") return { error: "invalid" };
            if (updated.error.code === "55000") return { error: "inactive" };
            throw new Error("Crew login update unavailable.");
          }
          const invalidatedAt = Date.parse(updated.data);
          if (invalidateSession) {
            if (!Number.isFinite(invalidatedAt)) throw new Error("Crew session invalidation was not confirmed.");
            await new Promise(resolve => setTimeout(resolve, Math.max(1500, invalidatedAt - Date.now() + 100)));
          }
        }
        if (isLoadRole(role)) {
          const assignment = await service.rpc("ground_breakers_save_crew", {
            p_user: actor, p_id: profile.id, p_first: profile.first_name, p_last: profile.last_name,
            p_truck: profile.truck, p_dot: profile.dot, p_phone: profile.phone, p_company: profile.company,
            p_position: profile.position, p_driver: accountId
          });
          if (assignment.error) {
            if (created) {
              const mappingCleanup = await service.from("ground_breakers_login_names").delete().eq("user_id", accountId);
              const accessCleanup = await service.from("ground_breakers_staff_access").delete().eq("user_id", accountId);
              const authCleanup = await service.auth.admin.deleteUser(accountId);
              if (mappingCleanup.error || accessCleanup.error || authCleanup.error) {
                console.error("Ground Breakers crew account rollback failed.");
              }
            }
            if (assignment.error.code === "42501") return { error: "denied" };
            if (assignment.error.code === "23505") return { error: "conflict" };
            if (assignment.error.code === "P0002") return { error: "missing" };
            if (assignment.error.code === "22023") return { error: "invalid" };
            if (assignment.error.code === "55000") return { error: "suspend" };
            throw new Error("Crew assignment unavailable.");
          }
        }
        return { id: accountId, username: value.username };
      }
    }
  };
}
