import { createClient } from "npm:@supabase/supabase-js@2";
import { handleContact } from "./handler.ts";

function projectServiceKey() {
  const legacy = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  if (legacy) return legacy;
  try {
    const keys: unknown = JSON.parse(Deno.env.get("SUPABASE_SECRET_KEYS") || "{}");
    return keys && typeof keys === "object" && "default" in keys && typeof keys.default === "string"
      ? keys.default : "";
  } catch {
    console.error("BBB contact service key configuration is invalid.");
    return "";
  }
}

Deno.serve(request => {
  const settings = {
    enabled: Deno.env.get("BBB_CONTACT_BACKEND_ENABLED") || "",
    turnstileSecret: Deno.env.get("TURNSTILE_SECRET_KEY") || "",
    turnstileHostname: Deno.env.get("TURNSTILE_HOSTNAME") || "",
    supabaseUrl: Deno.env.get("SUPABASE_URL") || "",
    serviceKey: projectServiceKey(),
  };
  return handleContact(request, {
    settings,
    verifyFetch: fetch,
    reserveAttempt: async () => {
      const client = createClient(settings.supabaseUrl, settings.serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data, error } = await client.rpc("bbb_contact_reserve_attempt");
      if (error || typeof data !== "boolean") {
        console.error("BBB contact rate limit is unavailable.", error?.code || "invalid result");
        throw new Error("Contact submission limit unavailable.");
      }
      return data;
    },
    insert: async contact => {
      const client = createClient(settings.supabaseUrl, settings.serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { error } = await client.from("bbb_contact_messages").insert(contact);
      if (error) console.error("BBB contact database insert failed.", error.code);
      return !error;
    },
  });
});
