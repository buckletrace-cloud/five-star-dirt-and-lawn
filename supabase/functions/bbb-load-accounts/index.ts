import { createClient } from "npm:@supabase/supabase-js@2";
import { handleLoadAccount } from "./handler.ts";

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
