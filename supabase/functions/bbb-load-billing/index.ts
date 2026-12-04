// BBB Load Log subscriptions through Square.
// Actions (POST JSON { action, ... }):
//   config      – public: Square app/location IDs, environment, and tiers for the card form.
//   start       – signed-in, email-verified login: create the company, admin profile and plan.
//   pay         – company admin: save a card with Square and start (or re-card) the subscription.
//   refresh     – company admin: re-read the subscription from Square.
//   changeTier  – company admin: switch tiers (blocked if the company has more users than the tier).
//   cancel      – company admin: cancel at the end of the paid period.
//   (While the holiday promo runs, new companies get a free month with no card needed;
//    a card added during it starts the Square subscription on the day the free month ends.)
//   setupPlans  – BBB owner: create the three Square plan variations once and return their IDs.
import { createClient } from "npm:@supabase/supabase-js@2";
import {
  TIERS, cardSummary, plansReady, readSubscription, squareConfig, squareRequest, tierById, SquareError,
} from "../_shared/square-billing.ts";

function projectKey(legacy: string, modern: string) {
  const key = Deno.env.get(legacy);
  if (key) return key;
  const keys: unknown = JSON.parse(Deno.env.get(modern) || "{}");
  return keys && typeof keys === "object" && "default" in keys && typeof keys.default === "string" ? keys.default : "";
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
const text = (value: unknown, max: number) => String(value ?? "").trim().slice(0, max);

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers });
  if (request.method !== "POST") return reply({ error: "POST is required." }, 405);
  const square = squareConfig(name => Deno.env.get(name));
  let body: Record<string, unknown>;
  try { body = await request.json(); } catch { return reply({ error: "Send a JSON request." }, 400); }
  const action = String(body.action || "");

  if (action === "config") {
    // The holiday promo (free first month) is decided by the database so there is one source of truth.
    let promo: { freeUntil: string; lastDay: string } | null = null;
    try {
      const url = Deno.env.get("SUPABASE_URL") || "";
      const serviceKey = projectKey("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS");
      if (url && serviceKey) {
        const db = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
        const [{ data: freeUntil }, { data: lastDay }] = await Promise.all([
          db.rpc("bbb_load_promo_free_until"), db.rpc("bbb_load_promo_last_day"),
        ]);
        if (freeUntil && lastDay) promo = { freeUntil: String(freeUntil), lastDay: String(lastDay) };
      }
    } catch (error) {
      console.error("Could not read the promo.", error);
    }
    return reply({
      ready: plansReady(square), applicationId: square?.applicationId || "", locationId: square?.locationId || "",
      environment: square?.environment || "sandbox", promo,
      tiers: TIERS.map(({ id, name, range, limit, cents }) => ({ id, name, range, limit, cents })),
    });
  }

  const token = request.headers.get("Authorization")?.replace(/^Bearer\s+/i, "");
  if (!token) return reply({ error: "Sign in is required." }, 401);
  try {
    const url = Deno.env.get("SUPABASE_URL") || "";
    const serviceKey = projectKey("SUPABASE_SERVICE_ROLE_KEY", "SUPABASE_SECRET_KEYS");
    if (!url || !serviceKey) return reply({ error: "Billing is not configured." }, 503);
    const admin = createClient(url, serviceKey, { auth: { persistSession: false, autoRefreshToken: false } });
    const { data: identity, error: identityError } = await admin.auth.getUser(token);
    const user = identity?.user;
    if (identityError || !user) return reply({ error: "Sign in is required." }, 401);
    const { data: owner, error: ownerError } = await admin.from("bbb_owners").select("user_id").eq("user_id", user.id).maybeSingle();
    if (ownerError) throw ownerError;

    if (action === "setupPlans") {
      if (!owner) return reply({ error: "Only the BBB owner can set up plans." }, 403);
      if (!square) return reply({ error: "Add the Square access token, application ID and location ID first." }, 503);
      const planKey = `bbb-load-plan-${square.locationId}`;
      const { catalog_object: plan } = await squareRequest(square, "POST", "/v2/catalog/object", {
        idempotency_key: planKey,
        object: { type: "SUBSCRIPTION_PLAN", id: "#bbb-load-plan", present_at_all_locations: true,
          subscription_plan_data: { name: "BBB Load Log", all_items: false } },
      });
      const variations: Record<string, string> = {};
      for (const tier of TIERS) {
        const { catalog_object: variation } = await squareRequest(square, "POST", "/v2/catalog/object", {
          idempotency_key: `${planKey}-${tier.id}`,
          object: { type: "SUBSCRIPTION_PLAN_VARIATION", id: `#bbb-load-${tier.id}`, present_at_all_locations: true,
            subscription_plan_variation_data: { name: `BBB Load Log – ${tier.range}`, subscription_plan_id: plan.id,
              phases: [{ ordinal: 0, cadence: "MONTHLY", pricing: { type: "STATIC", price_money: { amount: tier.cents, currency: "USD" } } }] } },
        });
        variations[tier.id] = variation.id;
      }
      return reply({ ok: true, secrets: { SQUARE_PLAN_T15: variations.t15, SQUARE_PLAN_T30: variations.t30, SQUARE_PLAN_T50: variations.t50 } });
    }

    if (action === "start") {
      // No accounts are created until Square is fully set up, so nobody is stuck unable to pay.
      if (!plansReady(square)) return reply({ error: "Sign-ups aren't open yet. Contact BBB Load Log." }, 503);
      if (owner) return reply({ error: "BBB owner logins can't sign up for a plan. Use a separate email." }, 403);
      if (!user.email_confirmed_at) return reply({ error: "Confirm your email first, then sign in again." }, 403);
      const tier = tierById(body.tier);
      if (!tier) return reply({ error: "Choose a plan." }, 400);
      const { data: companyId, error } = await admin.rpc("bbb_load_create_subscriber", {
        p_user: user.id, p_company_name: text(body.companyName, 200), p_first_name: text(body.firstName, 100),
        p_last_name: text(body.lastName, 100), p_phone: text(body.phone, 100), p_tier: tier.id,
      });
      if (error) {
        if (error.code === "22023") return reply({ error: "Enter your first name, last name, and business name." }, 400);
        if (error.code === "23505") return reply({ error: "This login already belongs to a Load Log company." }, 409);
        throw error;
      }
      return reply({ ok: true, companyId });
    }

    // Everything else is for a company admin with a subscription.
    const companyId = String(body.companyId || "");
    if (!uuid.test(companyId)) return reply({ error: "Choose a company." }, 400);
    const { data: member, error: memberError } = await admin.from("bbb_load_members")
      .select("role,company_id").eq("user_id", user.id).maybeSingle();
    if (memberError) throw memberError;
    if (!owner && (member?.role !== "admin" || member.company_id !== companyId)) {
      return reply({ error: "Only this company's admin can manage its plan." }, 403);
    }
    const { data: plan, error: planError } = await admin.from("bbb_load_subscriptions").select("*").eq("company_id", companyId).maybeSingle();
    if (planError) throw planError;
    if (!plan) return reply({ error: "This company doesn't have a subscription." }, 404);
    if (!square || !plansReady(square)) return reply({ error: "Payments aren't set up yet. Contact BBB Load Log." }, 503);
    const save = async (values: Record<string, unknown>) => {
      const { error } = await admin.from("bbb_load_subscriptions").update({ ...values, updated_at: new Date().toISOString() }).eq("company_id", companyId);
      if (error) throw error;
    };
    const sync = async () => {
      if (!plan.square_subscription_id) return { openInvoiceUrl: "" };
      const result = await readSubscription(square, plan.square_subscription_id);
      await save(result.row);
      return { openInvoiceUrl: result.openInvoiceUrl };
    };

    if (action === "refresh") return reply({ ok: true, ...(await sync()) });

    if (action === "pay") {
      const cardToken = text(body.cardToken, 500);
      if (!cardToken) return reply({ error: "Enter a card." }, 400);
      let customerId = plan.square_customer_id;
      if (!customerId) {
        const { data: company } = await admin.from("bbb_load_companies").select("name,contact_person,phone").eq("id", companyId).maybeSingle();
        const { customer } = await squareRequest(square, "POST", "/v2/customers", {
          idempotency_key: `bbb-load-customer-${companyId}`,
          email_address: user.email, company_name: company?.name || undefined, reference_id: companyId,
          note: "BBB Load Log subscription",
        });
        customerId = customer.id;
        await save({ square_customer_id: customerId });
      }
      const { card } = await squareRequest(square, "POST", "/v2/cards", {
        idempotency_key: crypto.randomUUID(), source_id: cardToken,
        verification_token: text(body.verificationToken, 1000) || undefined,
        card: { customer_id: customerId, reference_id: companyId },
      });
      await save({ square_card_id: card.id, card_summary: cardSummary(card) });
      const reusable = plan.square_subscription_id && ["PENDING", "ACTIVE", "PAUSED"].includes(plan.square_status);
      if (reusable) {
        // Same subscription, new card for upcoming charges.
        const { subscription } = await squareRequest(square, "GET", `/v2/subscriptions/${encodeURIComponent(plan.square_subscription_id)}`);
        await squareRequest(square, "PUT", `/v2/subscriptions/${encodeURIComponent(plan.square_subscription_id)}`,
          { subscription: { card_id: card.id, version: subscription.version } });
      } else {
        // During a free month, the first charge waits until the free month ends.
        const today = new Date().toLocaleDateString("en-CA", { timeZone: "America/Chicago" });
        const startDate = typeof plan.free_until === "string" && plan.free_until > today ? plan.free_until : undefined;
        const { subscription } = await squareRequest(square, "POST", "/v2/subscriptions", {
          idempotency_key: `bbb-load-sub-${companyId}-${card.id}`,
          location_id: square.locationId, plan_variation_id: square.planVariations[plan.tier as keyof typeof square.planVariations],
          customer_id: customerId, card_id: card.id, source: { name: "BBB Load Log" },
          ...(startDate ? { start_date: startDate } : {}),
        });
        plan.square_subscription_id = subscription.id;
        await save({ square_subscription_id: subscription.id, square_status: subscription.status || "PENDING", payment_ok: false });
      }
      return reply({ ok: true, ...(await sync()) });
    }

    if (action === "changeTier") {
      const tier = tierById(body.tier);
      if (!tier) return reply({ error: "Choose a plan." }, 400);
      if (tier.id === plan.tier) return reply({ ok: true });
      const { count, error: countError } = await admin.from("bbb_load_members").select("user_id", { count: "exact", head: true }).eq("company_id", companyId);
      if (countError) throw countError;
      if ((count || 0) > tier.limit) {
        return reply({ error: `This company has ${count} users. Remove logins down to ${tier.limit} before switching to this plan.` }, 409);
      }
      if (plan.square_subscription_id && ["PENDING", "ACTIVE", "PAUSED"].includes(plan.square_status)) {
        await squareRequest(square, "POST", `/v2/subscriptions/${encodeURIComponent(plan.square_subscription_id)}/swap-plan`,
          { new_plan_variation_id: square.planVariations[tier.id] });
      }
      await save({ tier: tier.id });
      return reply({ ok: true, ...(await sync()) });
    }

    if (action === "cancel") {
      if (!plan.square_subscription_id) return reply({ error: "There is no active subscription to cancel." }, 409);
      if (["PENDING", "ACTIVE", "PAUSED"].includes(plan.square_status)) {
        await squareRequest(square, "POST", `/v2/subscriptions/${encodeURIComponent(plan.square_subscription_id)}/cancel`);
      }
      return reply({ ok: true, ...(await sync()) });
    }

    return reply({ error: "Unknown action." }, 400);
  } catch (error) {
    console.error("BBB Load Log billing failed.", error);
    if (error instanceof SquareError) {
      if (error.codes.some(code => ["CARD_DECLINED", "GENERIC_DECLINE", "INSUFFICIENT_FUNDS", "INVALID_CARD", "INVALID_EXPIRATION",
        "CVV_FAILURE", "ADDRESS_VERIFICATION_FAILURE", "CARD_DECLINED_VERIFICATION_REQUIRED", "INVALID_CARD_DATA"].includes(code))) {
        return reply({ error: "The card was declined or couldn't be saved. Check the details or try another card." }, 402);
      }
      return reply({ error: "Square couldn't complete this request. Try again, or contact BBB Load Log." }, 502);
    }
    return reply({ error: "Something went wrong with billing. Try again." }, 500);
  }
});
