// Test project only. Generated from the production function source.
import { createClient } from "npm:@supabase/supabase-js@2";

import type { SupabaseClient } from "npm:@supabase/supabase-js@2";

type Dependencies = {
  url: string;
  serviceKey: string;
  createAdmin: (url: string, serviceKey: string) => SupabaseClient;
};
const headers = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
function reply(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...headers, "Content-Type": "application/json" } });
}
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handleLoadAccount(request: Request, deps: Dependencies): Promise<Response> {
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") return reply({ error: "POST is required." }, 405);
  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return reply({ error: "Sign in is required." }, 401);
  try {
    const { url, serviceKey } = deps;
    if (!url || !serviceKey) return reply({ error: "Account creation is not configured." }, 503);
    const admin = deps.createAdmin(url, serviceKey);
    const { data: identity, error: identityError } = await admin.auth.getUser(token);
    if (identityError || !identity.user) return reply({ error: "Sign in is required." }, 401);
    const body = await request.json() as Record<string, unknown>;
    const companyId = String(body.companyId || "");
    const crewId = String(body.crewId || "");
    const role = String(body.role || "");
    const username = String(body.username || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!uuid.test(companyId) || !["admin", "driver"].includes(role) ||
      (role === "driver" && !uuid.test(crewId)) || (role === "admin" && crewId) ||
      !/^[a-z0-9._-]{3,32}$/.test(username)) {
      return reply({ error: "Enter a valid company and username." }, 400);
    }
    if ([...password].length < 12 || new TextEncoder().encode(password).length > 72) {
      return reply({ error: "Password must be at least 12 characters and no more than 72 UTF-8 bytes." }, 400);
    }
    const { data: owner, error: ownerError } = await admin.from("bbb_owners")
      .select("user_id").eq("user_id", identity.user.id).maybeSingle();
    if (ownerError) throw ownerError;
    const { data: member, error: memberError } = await admin.from("bbb_load_members")
      .select("role,company_id").eq("user_id", identity.user.id).is("archived_at", null).maybeSingle();
    if (memberError) throw memberError;
    if (!owner && (role !== "driver" || member?.role !== "admin" || member.company_id !== companyId)) {
      return reply({ error: "You cannot create this account." }, 403);
    }
    const { data: company, error: companyError } = await admin.from("bbb_load_companies")
      .select("id").eq("id", companyId).is("archived_at", null).maybeSingle();
    if (companyError) throw companyError;
    if (!company) return reply({ error: "Company not found." }, 404);
    if (role === "driver") {
      const { data: crew, error: crewError } = await admin.from("bbb_load_crew")
        .select("id").eq("id", crewId).eq("company_id", companyId).is("archived_at", null).maybeSingle();
      if (crewError) throw crewError;
      if (!crew) return reply({ error: "Crew profile not found for this company." }, 404);
    }
    const encodedUsername = [...username].map(char => char.charCodeAt(0).toString(16).padStart(2, "0")).join("");
    const email = `${encodedUsername}@login.bbblog.invalid`;
    let result;
    try {
      result = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    } catch (error) {
      console.error("Could not confirm BBB Load Log Auth creation for username.", username, error);
      return reply({ error: "Could not confirm account creation. Do not retry until an administrator checks the account." }, 503);
    }
    const { data: created, error: createError } = result;
    if (createError || !created.user) {
      if (createError && [400, 409, 422].includes(createError.status || 0)) {
        return reply({ error: "Could not create this login. Check the username and password." }, 409);
      }
      console.error("Could not confirm BBB Load Log Auth creation for username.", username, createError);
      return reply({ error: "Could not confirm account creation. Do not retry until an administrator checks the account." }, 503);
    }
    let saveError;
    try {
      ({ error: saveError } = await admin.rpc("bbb_load_provision_member", {
        p_actor: identity.user.id, p_user: created.user.id, p_company: companyId,
        p_role: role, p_crew: role === "driver" ? crewId : null,
      }));
    } catch (error) {
      console.error("Could not confirm BBB Load Log membership; account requires reconciliation.", created.user.id, error);
      return reply({ error: "Could not confirm account creation. Do not retry until an administrator checks the account." }, 503);
    }
    if (saveError) {
      if (!["22023", "23502", "23503", "23505", "23514", "42501"].includes(saveError.code)) {
        console.error("Could not confirm BBB Load Log membership; account requires reconciliation.", created.user.id, saveError);
        return reply({ error: "Could not confirm account creation. Do not retry until an administrator checks the account." }, 503);
      }
      let cleanupError;
      try {
        ({ error: cleanupError } = await admin.auth.admin.deleteUser(created.user.id));
      } catch (error) {
        console.error("Could not confirm cleanup of BBB Load Log account.", created.user.id, error);
        return reply({ error: "Account creation failed and requires administrator cleanup before retrying." }, 503);
      }
      if (cleanupError) {
        console.error("Could not remove an unlinked BBB Load Log account.", created.user.id, cleanupError);
        return reply({ error: "Account creation failed and requires administrator cleanup before retrying." }, 503);
      }
      if (saveError.code === "23505") return reply({ error: "This crew profile already has a login." }, 409);
      throw saveError;
    }
    return reply({ ok: true });
  } catch (error) {
    console.error("Could not create BBB Load Log account.", error);
    return reply({ error: "Could not create the account. Check the setup before retrying." }, 500);
  }
}


function projectKey(legacy: string, modern: string) {
  const key = Deno.env.get(legacy);
  if (key) return key;
  try {
    const keys: unknown = JSON.parse(Deno.env.get(modern) || "{}");
    return keys && typeof keys === "object" && "default" in keys && typeof keys.default === "string"
      ? keys.default : "";
  } catch (error) {
    console.error("BBB Load Log service key configuration is invalid.", error);
    return "";
  }
}

Deno.serve(request => handleLoadAccount(request, {
  url: Deno.env.get("SUPABASE_URL") || "",
  serviceKey: projectKey("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS"),
  createAdmin: (url, serviceKey) => createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  }),
}));
