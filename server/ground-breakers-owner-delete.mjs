const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const kinds = ["load", "property", "crew"];
const reply = (status, data) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

async function readRequest(request) {
  const length = request.headers.get("content-length");
  if (!length || !/^\d+$/.test(length) || Number(length) > 1024 ||
      !/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "") || !request.body) throw new Error("Invalid request.");
  const reader = request.body.getReader(), chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 1024) { await reader.cancel(); throw new Error("Invalid request."); }
      chunks.push(Buffer.from(value));
    }
    const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!data || Array.isArray(data) || Object.keys(data).sort().join(",") !== "confirm,id,kind,version" ||
        data.confirm !== true || !kinds.includes(data.kind) || !idPattern.test(data.id || "") ||
        typeof data.version !== "string" || !/^[0-9]{1,10}$/.test(data.version)) throw new Error("Invalid request.");
    return data;
  } finally { reader.releaseLock(); }
}

export async function handleGroundOwnerDelete(request, deps = {}) {
  if (deps.enabled !== true || !idPattern.test(deps.ownerId || "") ||
      typeof deps.verifyBbbOwner !== "function" || typeof deps.reserveAttempt !== "function" ||
      typeof deps.list !== "function" || typeof deps.remove !== "function") {
    return reply(503, { error: "Owner deletion is not configured." });
  }
  const match = /^Bearer ([^\s]{1,8192})$/.exec(request.headers.get("authorization") || "");
  if (!match) return reply(401, { error: "Owner sign-in required." });
  try {
    if (await deps.reserveAttempt(request) !== true) return reply(429, { error: "Try again later." });
    const identity = await deps.verifyBbbOwner(match[1]);
    if (!identity || identity.verified !== true || identity.company !== "bbb" || identity.role !== "owner" ||
        typeof identity.id !== "string" || identity.id.toLowerCase() !== deps.ownerId.toLowerCase()) {
      return reply(403, { error: "Access denied." });
    }
  } catch {
    console.error("BBB owner deletion authorization unavailable.");
    return reply(503, { error: "Owner verification is unavailable." });
  }
  if (request.method === "GET") {
    const params = new URL(request.url).searchParams;
    const values = params.getAll("kind");
    if (values.length !== 1 || !kinds.includes(values[0]) || [...params.keys()].some(key => key !== "kind")) {
      return reply(400, { error: "Select a record type." });
    }
    try {
      const rows = await deps.list(values[0]);
      if (!Array.isArray(rows) || rows.length > 200 || rows.some(row =>
        !row || !idPattern.test(row.id || "") || typeof row.label !== "string" || row.label.length > 1000 ||
        typeof row.version !== "string" || !/^[0-9]{1,10}$/.test(row.version))) throw new Error("Invalid list.");
      return reply(200, { records: rows.map(({ id, label, version }) => ({ id, label, version })) });
    } catch {
      console.error("Ground Breakers owner record list unavailable.");
      return reply(503, { error: "Could not load records." });
    }
  }
  let data;
  try { data = await readRequest(request); } catch { return reply(400, { error: "Confirm a valid record." }); }
  try {
    const result = await deps.remove(deps.ownerId, data.kind, data.id, data.version);
    if (result === "linked") return reply(409, { error: "This record changed or has related records. Refresh and resolve any links first." });
    if (result === false) return reply(404, { error: "Record not found." });
    if (result !== true) throw new Error("Invalid deletion result.");
    return reply(200, { deleted: true });
  } catch {
    console.error("Ground Breakers owner deletion could not be confirmed.");
    return reply(503, { error: "Could not confirm deletion. Refresh before retrying." });
  }
}

export function groundOwnerDeleteDependencies({ enabled, ownerId, verifyBbbOwner, reserveAttempt, projectUrl, serviceKey, createClient } = {}) {
  if (enabled !== true || !idPattern.test(ownerId || "") || typeof verifyBbbOwner !== "function" ||
      typeof reserveAttempt !== "function" || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(projectUrl || "") ||
      typeof serviceKey !== "string" || !serviceKey.trim() || typeof createClient !== "function") return { enabled: false };
  const client = () => createClient(projectUrl, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
  return {
    enabled: true, ownerId, verifyBbbOwner, reserveAttempt,
    async list(kind) {
      const result = await client().rpc("ground_breakers_owner_delete_list", { p_kind: kind });
      if (result.error) throw new Error("List unavailable.");
      return result.data;
    },
    async remove(actor, kind, id, version) {
      const result = await client().rpc("ground_breakers_owner_delete", { p_actor: actor, p_kind: kind, p_id: id, p_version: version });
      if (result.error) {
        if (["23503", "55000", "40001"].includes(result.error.code)) return "linked";
        throw new Error("Deletion unavailable.");
      }
      return result.data;
    }
  };
}
