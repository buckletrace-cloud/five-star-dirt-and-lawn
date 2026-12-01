// Receives Square notifications for BBB Load Log subscriptions and keeps each company's
// paid/unpaid status current. Subscribe in the Square Developer Console to:
//   subscription.created, subscription.updated, invoice.payment_made,
//   invoice.scheduled_charge_failed, invoice.updated
// Every notification is checked against SQUARE_WEBHOOK_SIGNATURE_KEY and SQUARE_WEBHOOK_URL.
import { createClient } from "npm:@supabase/supabase-js@2";
import { readSubscription, squareConfig, verifySquareSignature } from "../_shared/square-billing.ts";

function projectKey(legacy: string, modern: string) {
  const key = Deno.env.get(legacy);
  if (key) return key;
  const keys: unknown = JSON.parse(Deno.env.get(modern) || "{}");
  return keys && typeof keys === "object" && "default" in keys && typeof keys.default === "string" ? keys.default : "";
}

Deno.serve(async request => {
  if (request.method !== "POST") return new Response("POST is required.", { status: 405 });
  const rawBody = await request.text();
  const valid = await verifySquareSignature(rawBody, request.headers.get("x-square-hmacsha256-signature"),
    Deno.env.get("SQUARE_WEBHOOK_SIGNATURE_KEY") || "", Deno.env.get("SQUARE_WEBHOOK_URL") || "");
  if (!valid) return new Response("Invalid signature.", { status: 403 });

  let event: Record<string, any>;
  try { event = JSON.parse(rawBody); } catch { return new Response("Bad JSON.", { status: 400 }); }
  const object = event?.data?.object || {};
  const subscriptionId = String(object.subscription?.id || object.invoice?.subscription_id || "");
  if (!subscriptionId) return new Response("ignored", { status: 200 });

  const square = squareConfig(name => Deno.env.get(name));
  const url = Deno.env.get("SUPABASE_URL") || "";
  const serviceKey = projectKey("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS");
  if (!square || !url || !serviceKey) return new Response("Not configured.", { status: 503 });
  const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
  try {
    const { data: plan, error } = await admin.from("bbb_load_subscriptions").select("company_id")
      .eq("square_subscription_id", subscriptionId).maybeSingle();
    if (error) throw error;
    // Not one of ours (another Square sale, or a sign-up still saving): nothing to do.
    if (!plan) return new Response("ignored", { status: 200 });
    // Always re-read from Square so out-of-order notifications can't leave a stale status.
    const { row } = await readSubscription(square, subscriptionId);
    const { error: saveError } = await admin.from("bbb_load_subscriptions").update(row).eq("company_id", plan.company_id);
    if (saveError) throw saveError;
    return new Response("ok", { status: 200 });
  } catch (error) {
    console.error("Could not process the Square notification.", event?.type, error);
    // A non-2xx reply makes Square retry later.
    return new Response("Try again.", { status: 500 });
  }
});
