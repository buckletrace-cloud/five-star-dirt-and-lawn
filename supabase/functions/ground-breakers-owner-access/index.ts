import { createClient } from "npm:@supabase/supabase-js@2";

function projectKey(legacy: string, modern: string, manual: string) {
  const key = Deno.env.get(legacy) || Deno.env.get(manual);
  if (key) return key;
  try {
    const keys: unknown = JSON.parse(Deno.env.get(modern) || "{}");
    return keys && typeof keys === "object" && "default" in keys && typeof keys.default === "string"
      ? keys.default : "";
  } catch { return ""; }
}

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });
}
// 64 hex characters plus a 4-character suffix stays under the 72-character password limit.
function randomPassword() {
  return Array.from(crypto.getRandomValues(new Uint8Array(32)), byte => byte.toString(16).padStart(2, "0")).join("") + "aA1!";
}

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") return reply({ error: "POST is required." }, 405);
  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return reply({ error: "BBB owner sign-in is required." }, 401);
  try {
    const ownerUrl = Deno.env.get("BBB_OWNER_AUTH_URL") || "";
    const ownerKey = Deno.env.get("BBB_OWNER_AUTH_PUBLIC_KEY") || "";
    const url = Deno.env.get("SUPABASE_URL") || "";
    const anonKey = projectKey("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS", "GB_ANON_KEY");
    const serviceKey = projectKey("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS", "GB_SERVICE_KEY");
    const missing = Object.entries({ BBB_OWNER_AUTH_URL: ownerUrl, BBB_OWNER_AUTH_PUBLIC_KEY: ownerKey, SUPABASE_URL: url,
      "SUPABASE_ANON_KEY or GB_ANON_KEY": anonKey, "SUPABASE_SERVICE_ROLE_KEY or GB_SERVICE_KEY": serviceKey })
      .filter(([, value]) => !value).map(([name]) => name);
    if (missing.length) {
      return reply({ error: `Ground Breakers owner access is not configured. Missing: ${missing.join(", ")}.` }, 503);
    }
    const owner = createClient(ownerUrl, ownerKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: identity, error: identityError } = await owner.auth.getUser(token);
    if (identityError || !identity.user) return reply({ error: "BBB owner sign-in is required." }, 401);
    const { data: membership, error: membershipError } = await owner.from("bbb_owners")
      .select("user_id").eq("user_id", identity.user.id).maybeSingle();
    if (membershipError) throw new Error("Could not verify BBB owner authorization.");
    if (!membership) return reply({ error: "This account does not have BBB owner access." }, 403);

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    let { data: account, error: accountError } = await admin.from("ground_breakers_bbb_owner_accounts")
      .select("user_id").eq("owner_user_id", identity.user.id).maybeSingle();
    if (accountError) throw new Error(`Could not verify the Ground Breakers owner account: ${accountError.message} (${accountError.code})`); // TEMP detail
    if (!account) {
      const email = `gb-owner-${crypto.randomUUID()}@ground-breakers.invalid`;
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email, password: randomPassword(), email_confirm: true,
      });
      if (createError || !created.user) throw new Error(`Could not create the Ground Breakers owner account: ${createError?.message} (${createError?.status})`); // TEMP detail
      const userId = created.user.id;
      try {
        const { error: accessError } = await admin.from("ground_breakers_staff_access")
          .insert({ user_id: userId, role: "owner", active: true, must_change_password: false });
        if (accessError) throw accessError;
        const { error: mappingError } = await admin.from("ground_breakers_bbb_owner_accounts")
          .insert({ owner_user_id: identity.user.id, user_id: userId });
        if (mappingError) throw mappingError;
        account = { user_id: userId };
      } catch (error) {
        const { error: accessCleanupError } = await admin.from("ground_breakers_staff_access").delete().eq("user_id", userId);
        const { error: mappingCleanupError } = await admin.from("ground_breakers_bbb_owner_accounts")
          .delete().eq("owner_user_id", identity.user.id).eq("user_id", userId);
        const { error: authCleanupError } = await admin.auth.admin.deleteUser(userId);
        if (accessCleanupError || mappingCleanupError || authCleanupError) {
          console.error("Ground Breakers owner account rollback failed.");
        }
        if ((error as { code?: string })?.code !== "23505") throw error;
        ({ data: account, error: accountError } = await admin.from("ground_breakers_bbb_owner_accounts")
          .select("user_id").eq("owner_user_id", identity.user.id).maybeSingle());
        if (accountError || !account) throw new Error("Could not reconcile the Ground Breakers owner account.");
      }
    }
    if (!account) throw new Error("Could not resolve the Ground Breakers owner account.");
    const { data: staff, error: staffError } = await admin.from("ground_breakers_staff_access")
      .select("user_id").eq("user_id", account.user_id).eq("role", "owner").eq("active", true)
      .eq("must_change_password", false).maybeSingle();
    if (staffError || !staff) throw new Error(`Ground Breakers owner membership is unavailable: ${staffError?.message}`); // TEMP detail
    const { data: user, error: userError } = await admin.auth.admin.getUserById(account.user_id);
    if (userError || !user.user?.email) throw new Error(`Could not find the Ground Breakers owner identity: ${userError?.message}`); // TEMP detail
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: user.user.email });
    if (linkError || !link?.properties?.hashed_token) throw new Error(`Could not create the Ground Breakers owner session: ${linkError?.message}`); // TEMP detail
    const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: session, error: sessionError } = await anon.auth.verifyOtp({
      token_hash: link.properties.hashed_token, type: "magiclink",
    });
    if (sessionError || !session.session || session.user?.id !== account.user_id) {
      throw new Error(`Could not establish the Ground Breakers owner session: ${sessionError?.message}`); // TEMP detail
    }
    const { error: auditError } = await admin.from("ground_breakers_bbb_owner_access_log")
      .insert({ owner_user_id: identity.user.id, user_id: account.user_id });
    if (auditError) throw new Error(`Could not record Ground Breakers owner access: ${auditError.message}`); // TEMP detail
    return reply({ access_token: session.session.access_token, expires_at: session.session.expires_at });
  } catch (error) {
    console.error("Ground Breakers BBB owner access failed.", error);
    // TEMPORARY test-branch diagnostics: remove once owner sign-in works.
    const e = error as { message?: string; code?: string; status?: number };
    const detail = [e?.message, e?.code, e?.status].filter(Boolean).join(" | ").slice(0, 200);
    return reply({ error: `Could not open Ground Breakers management. Check the owner setup and connection. [${detail || "no detail"}]` }, 500);
  }
});
