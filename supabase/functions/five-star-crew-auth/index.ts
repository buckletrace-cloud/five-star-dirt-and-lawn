import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const url = Deno.env.get("SUPABASE_URL") || "";
function defaultKey(name: string) {
  const value = Deno.env.get(name);
  if (!value) return "";
  try {
    const keys: unknown = JSON.parse(value);
    if (keys && typeof keys === "object" && "default" in keys && typeof keys.default === "string") return keys.default;
    console.error(`${name} does not contain a default key.`);
  } catch (error) {
    console.error(`Could not read ${name}.`, error);
  }
  return "";
}
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || defaultKey("SUPABASE_PUBLISHABLE_KEYS");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || defaultKey("SUPABASE_SECRET_KEYS");
const pepper = Deno.env.get("FIVE_STAR_PIN_PEPPER") || "";
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const iterations = 310_000;

function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });
}
function base64Url(bytes: Uint8Array) {
  let binary = "";
  bytes.forEach(byte => binary += String.fromCharCode(byte));
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function fromBase64Url(value: string) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(base64.padEnd(Math.ceil(base64.length / 4) * 4, "=")), character => character.charCodeAt(0));
}
async function digest(value: string) {
  return base64Url(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))));
}
async function hashPin(pin: string, salt = crypto.getRandomValues(new Uint8Array(16))) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(`${pepper}:${pin}`), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations, hash: "SHA-256" }, key, 256);
  return { salt: base64Url(salt), hash: base64Url(new Uint8Array(bits)) };
}
async function verifyPin(pin: string, salt: string, expected: string) {
  const actual = fromBase64Url((await hashPin(pin, fromBase64Url(salt))).hash);
  const wanted = fromBase64Url(expected);
  if (actual.length !== wanted.length) return false;
  let difference = 0;
  for (let i = 0; i < actual.length; i++) difference |= actual[i] ^ wanted[i];
  return difference === 0;
}
function validUsername(value: string) {
  return /^[a-z0-9._-]{3,32}$/.test(value);
}
async function requireAdmin(request: Request, admin: SupabaseClient) {
  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return false;
  const { data: user, error } = await admin.auth.getUser(token);
  if (error || !user.user) return false;
  const { data: role, error: roleError } = await admin.from("five_star_admins")
    .select("user_id").eq("user_id", user.user.id).maybeSingle();
  if (roleError) throw new Error("Could not verify Five Star Admin access.");
  return Boolean(role);
}
async function signIn(body: Record<string, unknown>, admin: SupabaseClient) {
  const username = String(body.username || "").trim().toLowerCase();
  const pin = String(body.pin || "");
  if (!validUsername(username) || !/^(?:\d{4}|\d{6})$/.test(pin)) {
    return reply({ error: "Enter a valid username and a four-digit PIN." }, 400);
  }
  const key = await digest(username);
  const { data: allowed, error: limitError } = await admin.rpc("five_star_reserve_login_attempt", { username_hash: key });
  if (limitError) throw new Error("Crew sign-in rate limiting is not configured.");
  if (!allowed) return reply({ error: "Too many sign-in attempts. Try again in 15 minutes." }, 429);

  const { data: account, error } = await admin.from("five_star_crew_accounts")
    .select("user_id,login_email,pin_salt,pin_hash").eq("username", username).maybeSingle();
  if (error) throw new Error("Could not check the crew login.");
  const matches = await verifyPin(pin, account?.pin_salt || "AAAAAAAAAAAAAAAAAAAAAA", account?.pin_hash || "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
  if (!account || !matches) return reply({ error: "Username or PIN is incorrect." }, 401);

  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: account.login_email });
  if (linkError || !link?.properties?.hashed_token) throw new Error("Could not create the crew session.");
  const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: session, error: sessionError } = await anon.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "magiclink" });
  if (sessionError || !session.session || session.user?.id !== account.user_id) throw new Error("Could not establish the crew session.");
  const { error: clearError } = await admin.rpc("five_star_clear_login_attempts", { username_hash: key });
  if (clearError) throw new Error("Could not clear the crew sign-in limit.");
  return reply({ session: { access_token: session.session.access_token, refresh_token: session.session.refresh_token } });
}
async function provision(request: Request, body: Record<string, unknown>, admin: SupabaseClient) {
  if (!await requireAdmin(request, admin)) return reply({ error: "Five Star Admin sign-in is required." }, 403);
  const profileId = String(body.profileId || "");
  const username = String(body.username || "").trim().toLowerCase();
  const pin = String(body.pin || "");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(profileId) || !validUsername(username)) {
    return reply({ error: "Enter a username of 3–32 letters, numbers, dots, underscores, or hyphens." }, 400);
  }
  if (pin && !/^\d{4}$/.test(pin)) return reply({ error: "The PIN must contain exactly four digits." }, 400);
  const { data: profile, error: profileError } = await admin.from("five_star_crew").select("id").eq("id", profileId).maybeSingle();
  if (profileError) throw new Error("Could not check the crew profile.");
  if (!profile) return reply({ error: "Crew profile not found." }, 404);
  const { data: existing, error: existingError } = await admin.from("five_star_crew_accounts").select("*").eq("profile_id", profileId).maybeSingle();
  if (existingError) throw new Error("Could not check the crew login.");
  if (!existing && !pin) return reply({ error: "A new crew login needs a four-digit PIN." }, 400);
  const credentials = pin ? await hashPin(pin) : null;
  if (existing) {
    const { error } = await admin.from("five_star_crew_accounts").update({
      username, pin_salt: credentials?.salt || existing.pin_salt, pin_hash: credentials?.hash || existing.pin_hash,
    }).eq("profile_id", profileId);
    if (error?.code === "23505") return reply({ error: "That username is already in use." }, 409);
    if (error) throw new Error("Could not update the crew login.");
    return reply({ ok: true });
  }
  const email = `${crypto.randomUUID()}@login.fivestar.invalid`;
  const password = base64Url(crypto.getRandomValues(new Uint8Array(48))) + "aA1!";
  const { data: created, error: createError } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
  if (createError || !created.user) throw new Error("Could not create the crew login.");
  const { error: saveError } = await admin.from("five_star_crew_accounts").insert({
    profile_id: profileId, user_id: created.user.id, username, login_email: email,
    pin_salt: credentials!.salt, pin_hash: credentials!.hash,
  });
  if (saveError) {
    const { error: cleanupError } = await admin.auth.admin.deleteUser(created.user.id);
    if (cleanupError) {
      console.error("Could not remove an unlinked Five Star login.", cleanupError);
      throw new Error("Could not save the crew login; an unlinked account needs Admin cleanup.");
    }
    if (saveError.code === "23505") return reply({ error: "That username is already in use or the crew login was already created." }, 409);
    throw new Error("Could not save the crew login.");
  }
  return reply({ ok: true });
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") return reply({ error: "POST is required." }, 405);
  if (!url || !anonKey || !serviceKey) return reply({ error: "Five Star crew sign-in is missing Supabase project keys." }, 503);
  if (pepper.length < 32) return reply({ error: "FIVE_STAR_PIN_PEPPER must be set to at least 32 characters." }, 503);
  try {
    const body = await request.json() as Record<string, unknown>;
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    if (body.action === "sign-in") return await signIn(body, admin);
    if (body.action === "provision") return await provision(request, body, admin);
    return reply({ error: "Unsupported action." }, 400);
  } catch (error) {
    console.error("Five Star crew authentication failed.", error);
    return reply({ error: "Crew authentication failed. Check the Five Star setup and try again." }, 500);
  }
});
