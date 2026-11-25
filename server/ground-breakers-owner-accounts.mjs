const idPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const reply = (status, data) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export function createBbbOwnerVerifier({ ownerAuthUrl, ownerAuthPublicKey, createClient } = {}) {
  if (!/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(ownerAuthUrl || "") ||
      typeof ownerAuthPublicKey !== "string" || !ownerAuthPublicKey.trim() ||
      typeof createClient !== "function") return null;
  return async token => {
    const client = createClient(ownerAuthUrl, ownerAuthPublicKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      global: { headers: { Authorization: `Bearer ${token}` } }
    });
    const identity = await client.auth.getUser(token);
    if (identity.error) {
      if (identity.error.status === 401 || identity.error.status === 403) return null;
      throw new Error("BBB identity provider unavailable.");
    }
    const id = identity.data?.user?.id;
    if (typeof id !== "string" || !idPattern.test(id)) return null;
    const owner = await client.from("bbb_owners").select("user_id").eq("user_id", id).maybeSingle();
    if (owner.error) throw new Error("BBB owner membership unavailable.");
    if (owner.data?.user_id !== id) return null;
    return { verified: true, company: "bbb", role: "owner", id };
  };
}

async function readTarget(request) {
  const length = request.headers.get("content-length");
  if (!length || !/^\d+$/.test(length) || Number(length) > 1024 ||
      !/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "") || !request.body) throw new Error("Invalid body.");
  const reader = request.body.getReader(), chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 1024) { await reader.cancel(); throw new Error("Invalid body."); }
      chunks.push(Buffer.from(value));
    }
    const data = JSON.parse(Buffer.concat(chunks).toString("utf8"));
    if (!data || Array.isArray(data) || Object.keys(data).join(",") !== "user_id" || !idPattern.test(data.user_id || "")) {
      throw new Error("Invalid target.");
    }
    return data.user_id;
  } finally { reader.releaseLock(); }
}

export async function handleGroundOwnerAccounts(request, deps = {}) {
  if (deps.enabled !== true || typeof deps.verifyBbbOwner !== "function" ||
      typeof deps.reserveAttempt !== "function" || typeof deps.suspend !== "function") {
    return reply(503, { error: "Account management is unavailable." });
  }
  const match = /^Bearer ([^\s]{1,8192})$/.exec(request.headers.get("authorization") || "");
  if (!match) return reply(401, { error: "Owner sign-in required." });
  try {
    if (await deps.reserveAttempt(request) !== true) return reply(429, { error: "Try again later." });
  } catch {
    console.error("Ground Breakers account protection unavailable.");
    return reply(503, { error: "Account management is unavailable." });
  }
  let identity;
  try { identity = await deps.verifyBbbOwner(match[1]); }
  catch { console.error("BBB owner verification unavailable."); return reply(503, { error: "Owner verification is unavailable." }); }
  if (!identity || identity.verified !== true || identity.company !== "bbb" ||
      identity.role !== "owner" || !idPattern.test(identity.id || "")) return reply(403, { error: "Access denied." });
  if (request.method === "GET") {
    if (typeof deps.list !== "function") return reply(503, { error: "Account listing is unavailable." });
    try {
      const entries = await deps.list();
      if (!Array.isArray(entries) || entries.length > 200 || entries.some(entry =>
        !entry || !idPattern.test(entry.user_id || "") || typeof entry.username !== "string" ||
        !/^[a-z0-9._-]{3,32}$/.test(entry.username) ||
        !["foreman", "admin", "truck_driver"].includes(entry.role) || typeof entry.active !== "boolean")) {
        throw new Error("Invalid account list.");
      }
      return reply(200, { accounts: entries.map(({ user_id, username, role, active }) => ({ user_id, username, role, active })) });
    } catch {
      console.error("Ground Breakers account list unavailable.");
      return reply(503, { error: "Could not load accounts." });
    }
  }
  let target;
  try { target = await readTarget(request); } catch { return reply(400, { error: "Invalid account request." }); }
  try {
    const result = await deps.suspend(identity.id, target);
    if (result === "missing") return reply(404, { error: "Account not found." });
    if (!["suspended", "already_suspended"].includes(result)) throw new Error("Invalid result.");
    return reply(200, { status: result, provider_revocation_pending: true });
  } catch {
    console.error("Ground Breakers suspension could not be confirmed.");
    return reply(503, { error: "Suspension could not be confirmed. Check the account before retrying." });
  }
}

export function groundOwnerAccountDependencies({ enabled, projectUrl, serviceKey, createClient, verifyBbbOwner, reserveAttempt } = {}) {
  if (enabled !== true || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(projectUrl || "") ||
      typeof serviceKey !== "string" || !serviceKey.trim() || typeof createClient !== "function" ||
      typeof verifyBbbOwner !== "function" || typeof reserveAttempt !== "function") return { enabled: false };
  return {
    enabled: true, verifyBbbOwner, reserveAttempt,
    async list() {
      const client = createClient(projectUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      });
      const result = await client.rpc("ground_breakers_list_logins");
      if (result.error) throw new Error("Account list unavailable.");
      return result.data;
    },
    async suspend(actor, target) {
      const client = createClient(projectUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      });
      const result = await client.rpc("ground_breakers_suspend_login", { p_actor: actor, p_target: target });
      if (result.error) throw new Error("Suspension unavailable.");
      return result.data;
    }
  };
}
