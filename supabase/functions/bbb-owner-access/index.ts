import { createClient } from "npm:@supabase/supabase-js@2";

function projectKey(legacy: string, modern: string) {
  const key = Deno.env.get(legacy);
  if (key) return key;
  const keys: unknown = JSON.parse(Deno.env.get(modern) || "{}");
  return keys && typeof keys === "object" && "default" in keys && typeof keys.default === "string"
    ? keys.default : "";
}

const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });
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
    const anonKey = projectKey("SUPABASE_ANON_KEY", "SUPABASE_PUBLISHABLE_KEYS");
    const serviceKey = projectKey("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS");
    if (!ownerUrl || !ownerKey || !url || !anonKey || !serviceKey) {
      return reply({ error: "BBB owner company access is not configured." }, 503);
    }
    const owner = createClient(ownerUrl, ownerKey, {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
    const { data: identity, error: identityError } = await owner.auth.getUser(token);
    if (identityError || !identity.user) return reply({ error: "BBB owner sign-in is required." }, 401);
    const { data: role, error: roleError } = await owner.from("bbb_owners")
      .select("user_id").eq("user_id", identity.user.id).maybeSingle();
    if (roleError) throw new Error("Could not verify BBB owner authorization.");
    if (!role) return reply({ error: "This account does not have BBB owner access." }, 403);

    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: account, error: accountError } = await admin.from("bbb_owner_accounts")
      .select("user_id").eq("owner_user_id", identity.user.id).maybeSingle();
    if (accountError) throw new Error("Could not verify the company owner account.");
    if (!account) return reply({ error: "Owner access has not been set up for this company." }, 403);
    const { data: user, error: userError } = await admin.auth.admin.getUserById(account.user_id);
    if (userError || !user.user?.email) throw new Error("Could not find the company owner account.");
    const { data: link, error: linkError } = await admin.auth.admin.generateLink({ type: "magiclink", email: user.user.email });
    if (linkError || !link?.properties?.hashed_token) throw new Error("Could not create the company owner session.");
    const anon = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await anon.auth.verifyOtp({ token_hash: link.properties.hashed_token, type: "magiclink" });
    if (error || !data.session || data.user?.id !== account.user_id) throw new Error("Could not establish the company owner session.");
    const { error: auditError } = await admin.from("bbb_owner_access_log").insert({ owner_user_id: identity.user.id });
    if (auditError) {
      const { error: signOutError } = await anon.auth.signOut({ scope: "local" });
      if (signOutError) console.error("Could not clear an unaudited owner session.", signOutError);
      throw new Error("Could not record company owner access.");
    }
    return reply({ session: { access_token: data.session.access_token, refresh_token: data.session.refresh_token } });
  } catch (error) {
    console.error("BBB owner company access failed.", error);
    return reply({ error: "Could not open company management. Check the owner setup and connection." }, 500);
  }
});
