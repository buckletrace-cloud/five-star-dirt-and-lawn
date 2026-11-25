const usernamePattern = /^[a-z0-9._-]{3,32}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const dummyEmail = "not-a-real-account@ground-breakers.invalid";
const reply = (status, data) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

async function readBody(request) {
  const length = request.headers.get("content-length");
  if (!length || !/^\d+$/.test(length) || Number(length) > 4096 ||
      !/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "") || !request.body) throw new Error("Invalid request.");
  const reader = request.body.getReader(), chunks = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > 4096) { await reader.cancel(); throw new Error("Invalid request."); }
      chunks.push(Buffer.from(value));
    }
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } finally { reader.releaseLock(); }
}

export async function handleGroundLogin(request, deps = {}) {
  if (deps.enabled !== true || typeof deps.reserveAttempt !== "function" || typeof deps.signIn !== "function") {
    return reply(503, { error: "Sign-in is unavailable." });
  }
  try {
    if (await deps.reserveAttempt(request) !== true) return reply(429, { error: "Try again later." });
  } catch {
    console.error("Ground Breakers sign-in protection unavailable.");
    return reply(503, { error: "Sign-in is unavailable." });
  }
  let data;
  try { data = await readBody(request); } catch { return reply(400, { error: "Invalid sign-in request." }); }
  if (!data || Array.isArray(data) || Object.keys(data).sort().join(",") !== "password,username" ||
      typeof data.username !== "string" || !usernamePattern.test(data.username.trim().toLowerCase()) ||
      typeof data.password !== "string" || data.password.length < 1 || data.password.length > 1024) {
    return reply(400, { error: "Invalid sign-in request." });
  }
  try {
    const result = await deps.signIn(data.username.trim().toLowerCase(), data.password);
    if (result === null) return reply(401, { error: "Invalid username or password." });
    if (typeof result?.accessToken !== "string" || !result.accessToken || !Number.isSafeInteger(result.expiresAt) ||
        result.expiresAt * 1000 <= Date.now()) {
      throw new Error("Invalid session.");
    }
    if (typeof result.mustChangePassword !== "boolean") throw new Error("Invalid password state.");
    if (result.mustChangePassword) return reply(200, { must_change_password: true });
    return reply(200, { access_token: result.accessToken, expires_at: result.expiresAt,
      must_change_password: false });
  } catch {
    console.error("Ground Breakers sign-in unavailable.");
    return reply(503, { error: "Sign-in is unavailable." });
  }
}

export function groundLoginDependencies({ enabled, projectUrl, anonKey, serviceKey, createClient, reserveAttempt } = {}) {
  if (enabled !== true || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(projectUrl || "") ||
      typeof anonKey !== "string" || !anonKey.trim() || typeof serviceKey !== "string" || !serviceKey.trim() ||
      typeof createClient !== "function" || typeof reserveAttempt !== "function") return { enabled: false };
  const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
  return {
    enabled: true, reserveAttempt,
    async signIn(username, password) {
      const service = createClient(projectUrl, serviceKey, options);
      const lookup = await service.rpc("ground_breakers_login_identity", { p_username: username });
      if (lookup.error || !Array.isArray(lookup.data) || lookup.data.length > 1) throw new Error("Identity lookup unavailable.");
      const identity = lookup.data[0] || null;
      if (identity && (typeof identity.must_change_password !== "boolean" || !uuidPattern.test(identity.user_id || "") ||
          !/^gb-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@ground-breakers\.invalid$/.test(identity.internal_email || ""))) {
        throw new Error("Invalid identity.");
      }
      const client = createClient(projectUrl, anonKey, options);
      const result = await client.auth.signInWithPassword({ email: identity?.internal_email || dummyEmail, password });
      if (result.error) {
        if (result.error.code === "invalid_credentials" || result.error.code === "invalid_grant") return null;
        throw new Error("Identity provider unavailable.");
      }
      if (!identity) return null;
      const session = result.data?.session;
      if (!session || typeof session.access_token !== "string" || !Number.isSafeInteger(session.expires_at)) throw new Error("Invalid session.");
      const verified = await client.auth.getUser(session.access_token);
      if (verified.error || verified.data?.user?.id !== identity.user_id) throw new Error("Identity verification failed.");
      return { accessToken: session.access_token, expiresAt: session.expires_at, mustChangePassword: identity.must_change_password };
    }
  };
}
