const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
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
function parseLoad(value) {
  if (!noExtra(value, ["id", "property_id", "material_id", "load_date", "pickup", "dropoff"]) ||
      !idPattern.test(value.id || "") || !idPattern.test(value.property_id || "") ||
      !idPattern.test(value.material_id || "") || !validDate(value.load_date) ||
      !validLocalTime(value.pickup) || !validLocalTime(value.dropoff)) throw new Error("Invalid load.");
  return value;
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
  if (parsed.driver_user_id && (parsed.position !== "Truck Driver" || !parsed.truck)) throw new Error("Invalid driver assignment.");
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
      !idPattern.test(identity.id || "") || !["owner", "foreman", "admin", "truck_driver"].includes(identity.role)) {
    return reply(403, { error: "Access denied." });
  }
  const path = new URL(request.url).pathname;
  const loadMatch = /^\/staff\/loads\/([0-9a-f-]{36})$/i.exec(path);
  if (!loadMatch && !["/staff/me", "/staff/destinations", "/staff/materials", "/staff/assignment", "/staff/loads", "/staff/today-loads"].includes(path) &&
      !manager(identity.role)) return reply(403, { error: "Access denied." });
  try {
    if (request.method === "GET" && path === "/staff/me") return reply(200, { id: identity.id, role: identity.role });
    if (request.method === "GET" && loadMatch) {
      if (identity.role !== "truck_driver" || !idPattern.test(loadMatch[1])) return reply(403, { error: "Access denied." });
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
      "/staff/pids": "pids", "/staff/properties": "properties", "/staff/crew": "crew" };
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
      if (identity.role !== "truck_driver") return reply(403, { error: "Access denied." });
      return reply(200, { assignment: await deps.staff.assignment(match[1], identity.id) });
    }
    if (request.method === "GET" && path === "/staff/today-loads") {
      if (identity.role !== "truck_driver") return reply(403, { error: "Access denied." });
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
    if (request.method !== "POST" || !["/staff/pids", "/staff/properties", "/staff/pid-property", "/staff/loads", "/staff/materials", "/staff/crew"].includes(path)) {
      return reply(404, { error: "Not found." });
    }
    if (path === "/staff/loads" && identity.role !== "truck_driver") return reply(403, { error: "Access denied." });
    if (path === "/staff/materials" && !["owner", "foreman"].includes(identity.role)) return reply(403, { error: "Access denied." });
    let payload, data;
    try {
      payload = await readJson(request);
      if (path === "/staff/pids") data = parsePid(payload);
      if (path === "/staff/properties") data = parseProperty(payload);
      if (path === "/staff/loads") data = parseLoad(payload);
      if (path === "/staff/materials") data = parseMaterial(payload);
      if (path === "/staff/crew") data = parseCrew(payload);
      if (path === "/staff/pid-property") {
        if (!noExtra(payload, ["pid", "property"])) throw new Error("Invalid request.");
        data = { pid: parsePid(payload.pid), property: parseProperty(payload.property) };
        if (data.property.id !== null || data.pid.pid !== data.property.pid) throw new Error("Invalid association.");
      }
    } catch { return reply(400, { error: "Invalid staff request details." }); }
    const saved = path === "/staff/loads" ? await deps.staff.submitLoad(match[1], data)
      : path === "/staff/materials" ? await deps.staff.saveMaterial(identity.id, data)
      : await deps.staff.save(identity.id, path, data);
    if (saved?.error === "denied") return reply(403, { error: "Access denied." });
    if (saved?.error === "conflict") return reply(409, { error: "Record or identifier is already in use." });
    if (saved?.error === "missing") return reply(404, { error: "Requested record is unavailable." });
    if (saved?.error === "invalid") return reply(400, { error: "Invalid staff request details." });
    if (saved?.error === "suspend") return reply(409, { error: "Suspend the existing driver's access before unlinking." });
    if (!saved || typeof saved.id !== "string" || !idPattern.test(saved.id)) throw new Error("Invalid persistence result.");
    return reply(200, { id: saved.id });
  } catch {
    console.error("Ground Breakers staff operation unavailable.");
    return reply(503, { error: "Staff operation is temporarily unavailable." });
  }
}

export function groundStaffDependencies({ enabled, projectUrl, anonKey, serviceKey, createClient, timeZone } = {}) {
  if (enabled !== true || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(projectUrl || "") ||
      typeof anonKey !== "string" || !anonKey.trim() || typeof serviceKey !== "string" || !serviceKey.trim() ||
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
      if (!["owner", "foreman", "admin", "truck_driver"].includes(role.data)) return null;
      return { verified: true, company: "ground-breakers", id: user.data.user.id, role: role.data };
    },
    staff: {
      pids: (token, offset) => list(token, "ground_breakers_pids", "id,pid,company,contact,phone,email,comments", offset),
      properties: (token, offset) => list(token, "ground_breakers_properties", "id,pid_id,category,status,owner,phone,email,address,notes,ground_breakers_pids(pid)", offset),
      materials: (token, offset) => list(token, "ground_breakers_materials", "id,name", offset),
      crew: (token, offset) => list(token, "ground_breakers_crew", "id,first_name,last_name,truck,dot,phone,company,position,driver_user_id", offset),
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
          .select("id,driver_id,driver_name,truck,property_id,pid,material_id,material,load_date,pickup_local,dropoff_local,submitted_at")
          .order("submitted_at", { ascending: true }).order("id", { ascending: true }).range(offset, offset + 100);
        if (date) query = query.eq("load_date", date);
        const result = await query;
        if (result.error || !Array.isArray(result.data)) throw new Error("Loads unavailable.");
        return result.data;
      },
      async load(token, id) {
        const result = await userClient(token).from("ground_breakers_loads")
          .select("id,pid,truck,material,load_date,pickup_local,dropoff_local,submitted_at")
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
          p_load_date: value.load_date, p_pickup: value.pickup, p_dropoff: value.dropoff
        });
        if (result.error) {
          const error = { "42501": "denied", "23505": "conflict", "P0002": "missing" }[result.error.code];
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
      }
    }
  };
}
