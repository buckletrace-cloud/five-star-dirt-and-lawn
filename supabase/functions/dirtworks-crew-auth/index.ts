import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2";

const url = Deno.env.get("SUPABASE_URL") || "";
function defaultKey(name: string) {
  const value = Deno.env.get(name);
  if (!value) return "";
  try {
    const keys: unknown = JSON.parse(value);
    if (keys && typeof keys === "object" && "default" in keys && typeof keys.default === "string") return keys.default;
  } catch (error) {
    console.error(`Could not read ${name}.`, error);
  }
  return "";
}
const anonKey = Deno.env.get("SUPABASE_ANON_KEY") || defaultKey("SUPABASE_PUBLISHABLE_KEYS");
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") || defaultKey("SUPABASE_SECRET_KEYS");
const pepper = Deno.env.get("DIRTWORKS_PIN_PEPPER") || "";
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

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
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", salt, iterations: 310_000, hash: "SHA-256" }, key, 256);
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
const validUsername = (value: string) => /^[a-z0-9._-]{3,32}$/.test(value);
const validId = (value: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);

async function isPrivileged(admin: SupabaseClient, userId: string) {
  const [foreman, propertyAdmin] = await Promise.all([
    admin.from("dirtworks_foremen").select("user_id").eq("user_id", userId).maybeSingle(),
    admin.from("dirtworks_property_admins").select("user_id").eq("user_id", userId).maybeSingle(),
  ]);
  if (foreman.error || propertyAdmin.error) throw new Error("Could not check account privileges.");
  return Boolean(foreman.data || propertyAdmin.data);
}
async function isOwner(admin: SupabaseClient, userId: string) {
  const { data, error } = await admin.from("bbb_owner_accounts").select("user_id").eq("user_id", userId).maybeSingle();
  if (error) throw new Error("Could not check BBB owner account protection.");
  return Boolean(data);
}
async function requireAdmin(request: Request, admin: SupabaseClient) {
  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return false;
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data.user) return false;
  const [foreman, propertyAdmin] = await Promise.all([
    admin.from("dirtworks_foremen").select("user_id").eq("user_id", data.user.id).maybeSingle(),
    admin.from("dirtworks_property_admins").select("user_id").eq("user_id", data.user.id).maybeSingle(),
  ]);
  if (foreman.error || propertyAdmin.error) throw new Error("Could not verify Dirtworks admin access.");
  return Boolean(foreman.data && propertyAdmin.data);
}
async function signIn(body: Record<string, unknown>, admin: SupabaseClient) {
  const username = String(body.username || "").trim().toLowerCase();
  const pin = String(body.pin || "");
  if (!validUsername(username) || !/^\d{4}$/.test(pin)) return reply({ error: "Enter a valid username and four-digit PIN." }, 400);
  const key = await digest(username);
  const { data: allowed, error: limitError } = await admin.rpc("dirtworks_reserve_crew_login", { username_hash: key });
  if (limitError) throw new Error("Crew sign-in rate limiting is not configured.");
  if (!allowed) return reply({ error: "Too many sign-in attempts. Try again in 15 minutes." }, 429);
  const { data: credentials, error } = await admin.from("dirtworks_crew_credentials")
    .select("crew_id,pin_salt,pin_hash").eq("username", username).maybeSingle();
  if (error) throw new Error("Could not check the crew login.");
  const matches = await verifyPin(pin, credentials?.pin_salt || "AAAAAAAAAAAAAAAAAAAAAA", credentials?.pin_hash || "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA");
  if (!credentials || !matches) return reply({ error: "Username or PIN is incorrect." }, 401);
  const { data: account, error: accountError } = await admin.from("dirtworks_crew_accounts")
    .select("user_id").eq("crew_id", credentials.crew_id).maybeSingle();
  if (accountError) throw new Error("Could not check the linked crew account.");
  if (!account || await isOwner(admin, account.user_id)) return reply({ error: "Username or PIN is incorrect." }, 401);
  const { data: profile, error: profileError } = await admin.from("dirtworks_crew")
    .select("category").eq("id", credentials.crew_id).maybeSingle();
  if (profileError || !profile) throw new Error("Could not check the crew position.");
  if (profile.category !== "Foreman" && await isPrivileged(admin, account.user_id)) {
    return reply({ error: "Username or PIN is incorrect." }, 401);
  }
  const { data: user, error: userError } = await admin.auth.admin.getUserById(account.user_id);
  if (userError || !user.user?.email) throw new Error("Could not find the linked crew account.");
  const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: user.user.email });
  if (linkError || !link?.properties?.hashed_token) throw new Error("Could not create the crew session.");
  const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const { data: session, error: sessionError } = await anon.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "magiclink" });
  if (sessionError || !session.session || session.user?.id !== account.user_id) throw new Error("Could not establish the crew session.");
  const { error: clearError } = await admin.rpc("dirtworks_clear_crew_login_attempts", { username_hash: key });
  if (clearError) throw new Error("Could not clear the crew sign-in limit.");
  return reply({ session: { access_token: session.session.access_token, refresh_token: session.session.refresh_token } });
}
async function adminAction(body: Record<string, unknown>, admin: SupabaseClient) {
  const crewId = String(body.crewId || "");
  if (!validId(crewId)) return reply({ error: "Invalid crew profile." }, 400);
  const { data: profile, error: profileError } = await admin.from("dirtworks_crew").select("id,category").eq("id", crewId).maybeSingle();
  if (profileError) throw new Error("Could not check the crew profile.");
  if (!profile) return reply({ error: "Crew profile not found." }, 404);
  const { data: existing, error: existingError } = await admin.from("dirtworks_crew_credentials")
    .select("username,pin_salt,pin_hash").eq("crew_id", crewId).maybeSingle();
  if (existingError) throw new Error("Could not check the crew login.");
  if (body.action === "status") return reply({ username: existing?.username || "" });
  const username = String(body.username || "").trim().toLowerCase();
  const pin = String(body.pin || "");
  if (!validUsername(username)) return reply({ error: "Use 3–32 letters, numbers, dots, underscores, or hyphens for the username." }, 400);
  if (pin && !/^\d{4}$/.test(pin)) return reply({ error: "The PIN must contain exactly four digits." }, 400);
  if (!existing && !pin) return reply({ error: "Enter a four-digit PIN for the new login." }, 400);
  const { data: account, error: accountError } = await admin.from("dirtworks_crew_accounts")
    .select("user_id").eq("crew_id", crewId).maybeSingle();
  if (accountError) throw new Error("Could not check the linked crew account.");
  if (account && (await isOwner(admin, account.user_id) ||
      (profile.category !== "Foreman" && await isPrivileged(admin, account.user_id)))) {
    return reply({ error: "This privileged account cannot use a crew PIN. Link a separate crew account instead." }, 400);
  }
  const credentials = pin ? await hashPin(pin) : { salt: existing!.pin_salt, hash: existing!.pin_hash };
  let userId = account?.user_id;
  let created = false;
  if (!userId) {
    const email = `${crypto.randomUUID()}@login.dirtworks.invalid`;
    const password = base64Url(crypto.getRandomValues(new Uint8Array(48))) + "aA1!";
    const { data, error } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) throw new Error("Could not create the crew login.");
    userId = data.user.id;
    created = true;
  }
  const { error: saveError } = await admin.rpc("dirtworks_save_crew_credentials", {
    p_crew_id: crewId, p_user_id: userId, p_username: username, p_salt: credentials.salt, p_hash: credentials.hash,
  });
  if (saveError) {
    if (created) {
      const { error: cleanupError } = await admin.auth.admin.deleteUser(userId);
      if (cleanupError) {
        console.error("Could not remove an unlinked Dirtworks account.", cleanupError);
        throw new Error("Could not save the login; an unlinked account needs admin cleanup.");
      }
    }
    if (saveError.code === "23505") return reply({ error: "That username is already in use or the crew account changed." }, 409);
    throw new Error("Could not save the crew login.");
  }
  return reply({ ok: true });
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") return reply({ error: "POST is required." }, 405);
  if (!url || !anonKey || !serviceKey || pepper.length < 32) return reply({ error: "Dirtworks crew sign-in is not configured." }, 503);
  try {
    const body = await request.json() as Record<string, unknown>;
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    if (body.action === "sign-in") return await signIn(body, admin);
    if (body.action !== "status" && body.action !== "provision") return reply({ error: "Unsupported action." }, 400);
    if (!await requireAdmin(request, admin)) return reply({ error: "Dirtworks admin sign-in is required." }, 403);
    return await adminAction(body, admin);
  } catch (error) {
    console.error("Dirtworks crew authentication failed.", error);
    return reply({ error: "Crew authentication failed. Check the Dirtworks setup and try again." }, 500);
  }
});
