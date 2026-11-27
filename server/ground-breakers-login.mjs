import { pbkdf2 as pbkdf2Callback, randomBytes, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";

const usernamePattern = /^[a-z0-9._-]{3,32}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const iterations = 310_000;
const pbkdf2 = promisify(pbkdf2Callback);
const reply = (status, data) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

function decodeBase64Url(value) {
  if (typeof value !== "string" || !/^[A-Za-z0-9_-]+$/.test(value)) return null;
  const decoded = Buffer.from(value, "base64url");
  return decoded.toString("base64url") === value ? decoded : null;
}

export async function hashGroundPin(pin, pepper, salt = randomBytes(16)) {
  if (typeof pin !== "string" || !/^\d{4}$/.test(pin) || typeof pepper !== "string" || pepper.length < 32) {
    throw new Error("PIN authentication is not configured.");
  }
  const hash = await pbkdf2(`${pepper}:${pin}`, salt, iterations, 32, "sha256");
  return { salt: salt.toString("base64url"), hash: hash.toString("base64url") };
}

async function verifyGroundPin(pin, pepper, salt, expected) {
  const decodedSalt = decodeBase64Url(salt), decodedExpected = decodeBase64Url(expected);
  const valid = decodedSalt?.length === 16 && decodedExpected?.length === 32;
  const credentials = await hashGroundPin(pin, pepper, valid ? decodedSalt : Buffer.alloc(16));
  const actual = Buffer.from(credentials.hash, "base64url");
  const wanted = valid ? decodedExpected : Buffer.alloc(32);
  return timingSafeEqual(actual, wanted) && valid;
}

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
  if (!data || Array.isArray(data) || Object.keys(data).sort().join(",") !== "pin,username" ||
      typeof data.username !== "string" || !usernamePattern.test(data.username.trim().toLowerCase()) ||
      typeof data.pin !== "string" || !/^\d{4}$/.test(data.pin)) {
    return reply(400, { error: "Invalid sign-in request." });
  }
  const username = data.username.trim().toLowerCase();
  if (typeof deps.reserveAccountAttempt === "function") {
    try {
      if (await deps.reserveAccountAttempt(username) !== true) return reply(429, { error: "Try again later." });
    } catch {
      console.error("Ground Breakers account sign-in protection unavailable.");
      return reply(503, { error: "Sign-in is unavailable." });
    }
  }
  try {
    const result = await deps.signIn(username, data.pin);
    if (result === null) return reply(401, { error: "Username or PIN is incorrect." });
    if (typeof result?.accessToken !== "string" || !result.accessToken || !Number.isSafeInteger(result.expiresAt) ||
        result.expiresAt * 1000 <= Date.now()) {
      throw new Error("Invalid session.");
    }
    return reply(200, { access_token: result.accessToken, expires_at: result.expiresAt });
  } catch {
    console.error("Ground Breakers sign-in unavailable.");
    return reply(503, { error: "Sign-in is unavailable." });
  }
}

export function groundLoginDependencies({ enabled, projectUrl, anonKey, serviceKey, pinPepper, createClient, reserveAttempt, reserveAccountAttempt } = {}) {
  if (enabled !== true || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(projectUrl || "") ||
      typeof anonKey !== "string" || !anonKey.trim() || typeof serviceKey !== "string" || !serviceKey.trim() ||
      typeof pinPepper !== "string" || pinPepper.length < 32 ||
      typeof createClient !== "function" || typeof reserveAttempt !== "function") return { enabled: false };
  const options = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };
  return {
    enabled: true, reserveAttempt, reserveAccountAttempt,
    async signIn(username, pin) {
      const service = createClient(projectUrl, serviceKey, options);
      const lookup = await service.rpc("ground_breakers_login_identity", { p_username: username });
      if (lookup.error || !Array.isArray(lookup.data) || lookup.data.length > 1) throw new Error("Identity lookup unavailable.");
      const identity = lookup.data[0] || null;
      if (identity && (!uuidPattern.test(identity.user_id || "") ||
          !/^gb-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@ground-breakers\.invalid$/.test(identity.internal_email || ""))) {
        throw new Error("Invalid identity.");
      }
      const matches = await verifyGroundPin(pin, pinPepper, identity?.pin_salt || "AAAAAAAAAAAAAAAAAAAAAA",
        identity?.pin_hash || "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
      if (!identity || !matches) return null;
      const link = await service.auth.admin.generateLink({ type: "magiclink", email: identity.internal_email });
      if (link.error || !link.data?.properties?.hashed_token) throw new Error("Could not create the crew session.");
      const client = createClient(projectUrl, anonKey, options);
      const session = await client.auth.verifyOtp({ token_hash: link.data.properties.hashed_token, type: "magiclink" });
      if (session.error || !session.data.session || session.data.user?.id !== identity.user_id) {
        throw new Error("Could not establish the crew session.");
      }
      return { accessToken: session.data.session.access_token, expiresAt: session.data.session.expires_at };
    }
  };
}
