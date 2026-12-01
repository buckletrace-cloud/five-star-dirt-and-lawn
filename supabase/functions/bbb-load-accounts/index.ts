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
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") return reply({ error: "POST is required." }, 405);
  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return reply({ error: "Sign in is required." }, 401);
  try {
    const url = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = projectKey("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS");
    if (!url || !serviceKey) return reply({ error: "Account creation is not configured." }, 503);
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: identity, error: identityError } = await admin.auth.getUser(token);
    if (identityError || !identity.user) return reply({ error: "Sign in is required." }, 401);
    const body = await request.json() as Record<string, unknown>;
    const action = String(body.action || "create");
    const companyId = String(body.companyId || "");
    const crewId = String(body.crewId || "");
    const role = String(body.role || "");
    const needsRole = action === "create" || action === "setRole";
    if (!["create", "setRole", "deleteCrew", "resetPassword"].includes(action) || !uuid.test(companyId) ||
      (crewId && !uuid.test(crewId)) || (needsRole && !["admin", "driver"].includes(role)) ||
      (action === "create" && role === "driver" && !uuid.test(crewId)) ||
      (["setRole", "deleteCrew", "resetPassword"].includes(action) && !uuid.test(crewId))) {
      return reply({ error: "Enter a valid company, crew profile, and role." }, 400);
    }
    const { data: owner, error: ownerError } = await admin.from("bbb_owners")
      .select("user_id").eq("user_id", identity.user.id).maybeSingle();
    if (ownerError) throw ownerError;
    const { data: member, error: memberError } = await admin.from("bbb_load_members")
      .select("role,company_id").eq("user_id", identity.user.id).maybeSingle();
    if (memberError) throw memberError;
    const companyAdmin = member?.role === "admin" && member.company_id === companyId;
    // Owners manage everything; company admins manage only crew-linked logins in their company.
    if (!owner && (!companyAdmin || !crewId)) {
      return reply({ error: "You cannot manage this account." }, 403);
    }
    const { data: company, error: companyError } = await admin.from("bbb_load_companies")
      .select("id").eq("id", companyId).maybeSingle();
    if (companyError) throw companyError;
    if (!company) return reply({ error: "Company not found." }, 404);
    if (crewId) {
      const { data: crew, error: crewError } = await admin.from("bbb_load_crew")
        .select("id").eq("id", crewId).eq("company_id", companyId).maybeSingle();
      if (crewError) throw crewError;
      if (!crew) return reply({ error: "Crew profile not found for this company." }, 404);
    }
    if (action === "setRole") {
      const { data: updated, error: updateError } = await admin.from("bbb_load_members")
        .update({ role }).eq("crew_id", crewId).eq("company_id", companyId).select("user_id");
      if (updateError) throw updateError;
      return reply({ ok: true, updated: updated?.length || 0 });
    }
    if (action === "resetPassword") {
      // Admins set a new password for a crew member's username login. Email logins reset
      // themselves through the emailed link, so an admin can't take over someone's email account.
      const password = String(body.password || "");
      if (password.length < 12 || password.length > 128) {
        return reply({ error: "Passwords need 12 to 128 characters." }, 400);
      }
      const { data: crewMember, error: crewMemberError } = await admin.from("bbb_load_members")
        .select("user_id").eq("crew_id", crewId).eq("company_id", companyId).maybeSingle();
      if (crewMemberError) throw crewMemberError;
      if (!crewMember) return reply({ error: "This crew member doesn't have a sign-in yet." }, 404);
      const { data: target, error: targetError } = await admin.auth.admin.getUserById(crewMember.user_id);
      if (targetError || !target.user) throw targetError || new Error("Login not found.");
      if (!String(target.user.email || "").endsWith("@login.bbblog.invalid")) {
        return reply({ error: "This person signs in with their email. They can use “Forgot password?” on the sign-in screen." }, 409);
      }
      const { error: updateError } = await admin.auth.admin.updateUserById(crewMember.user_id, { password });
      if (updateError) {
        return reply({ error: "Choose a stronger password (not a common one)." }, 400);
      }
      return reply({ ok: true });
    }
    if (action === "deleteCrew") {
      const { data: records, error: recordsError } = await admin.from("bbb_load_records")
        .select("id").eq("crew_id", crewId).limit(1);
      if (recordsError) throw recordsError;
      if (records?.length) {
        return reply({ error: "This crew member has recorded loads and cannot be deleted." }, 409);
      }
      const { data: crewMember, error: crewMemberError } = await admin.from("bbb_load_members")
        .select("user_id").eq("crew_id", crewId).eq("company_id", companyId).maybeSingle();
      if (crewMemberError) throw crewMemberError;
      if (crewMember?.user_id === identity.user.id) {
        return reply({ error: "You cannot delete your own profile and login." }, 400);
      }
      if (crewMember) {
        const { error: userError } = await admin.auth.admin.deleteUser(crewMember.user_id);
        if (userError) throw userError;
      }
      const { error: countersError } = await admin.from("bbb_load_day_counters")
        .delete().eq("crew_id", crewId).eq("company_id", companyId);
      if (countersError) throw countersError;
      const { error: crewDeleteError } = await admin.from("bbb_load_crew")
        .delete().eq("id", crewId).eq("company_id", companyId);
      if (crewDeleteError) throw crewDeleteError;
      return reply({ ok: true });
    }
    const username = String(body.username || "").trim().toLowerCase();
    const password = String(body.password || "");
    if (!/^[a-z0-9._-]{3,32}$/.test(username) || password.length < 12 || password.length > 128) {
      return reply({ error: "Enter a valid username and password of 12 to 128 characters." }, 400);
    }
    const encodedUsername = [...username].map(char => char.charCodeAt(0).toString(16).padStart(2, "0")).join("");
    const email = `${encodedUsername}@login.bbblog.invalid`;
    const { data: created, error: createError } = await admin.auth.admin.createUser({ email, password, email_confirm: true });
    if (createError || !created.user) return reply({ error: "Could not create this login. The username may already be in use." }, 409);
    const { error: saveError } = await admin.from("bbb_load_members").insert({
      user_id: created.user.id, company_id: companyId, role, crew_id: crewId || null,
    });
    if (saveError) {
      const { error: cleanupError } = await admin.auth.admin.deleteUser(created.user.id);
      if (cleanupError) {
        console.error("Could not remove an unlinked BBB Load Log account.", cleanupError);
        throw new Error("Unlinked account requires administrator cleanup.");
      }
      if (saveError.code === "23505") return reply({ error: "This crew profile already has a login." }, 409);
      // The plan's user limit (bbb_load_subscriptions.sql) blocks extra logins.
      if (saveError.code === "23514") return reply({ error: saveError.message || "This plan's user limit is reached." }, 409);
      throw saveError;
    }
    return reply({ ok: true });
  } catch (error) {
    console.error("Could not create BBB Load Log account.", error);
    return reply({ error: "Could not create the account. Check the setup and try again." }, 500);
  }
});
