import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  TIERS, cardSummary, invoicePaid, plansReady, readSubscription, squareConfig, subscriptionRow, tierById, verifySquareSignature,
} from "../supabase/functions/_shared/square-billing.ts";

const env = values => name => values[name];
const full = {
  SQUARE_ACCESS_TOKEN: "token", SQUARE_LOCATION_ID: "LOC", SQUARE_APPLICATION_ID: "sandbox-app",
  SQUARE_PLAN_T15: "V15", SQUARE_PLAN_T30: "V30", SQUARE_PLAN_T50: "V50"
};

test("tiers match the price list", () => {
  assert.deepEqual(TIERS.map(t => [t.id, t.limit, t.cents]), [["t15", 15, 1500], ["t30", 30, 2500], ["t50", 50, 4000]]);
  assert.equal(tierById("t30").range, "16–30 users");
  assert.equal(tierById("t99"), null);
});

test("Square settings are read from secrets", () => {
  assert.equal(squareConfig(env({})), null);
  const config = squareConfig(env(full));
  assert.equal(config.environment, "sandbox", "defaults to sandbox");
  assert.equal(plansReady(config), true);
  assert.equal(plansReady(squareConfig(env({ ...full, SQUARE_PLAN_T50: "" }))), false);
  assert.equal(squareConfig(env({ ...full, SQUARE_ENVIRONMENT: "production" })).environment, "production");
});

test("webhook signatures: URL + body, base64 HMAC-SHA256", async () => {
  const key = "sig-key", url = "https://x.supabase.co/functions/v1/bbb-load-square-webhook", body = '{"type":"invoice.payment_made"}';
  const good = createHmac("sha256", key).update(url + body).digest("base64");
  assert.equal(await verifySquareSignature(body, good, key, url), true);
  assert.equal(await verifySquareSignature(body + " ", good, key, url), false, "body tampered");
  assert.equal(await verifySquareSignature(body, good, key, url + "/"), false, "URL must match exactly");
  assert.equal(await verifySquareSignature(body, good, "other", url), false);
  assert.equal(await verifySquareSignature(body, null, key, url), false);
  assert.equal(await verifySquareSignature(body, good, "", url), false, "no key configured = reject");
});

test("subscription and invoice status mapping", () => {
  assert.equal(invoicePaid("PAID"), true);
  assert.equal(invoicePaid("UNPAID"), false);
  assert.equal(invoicePaid("FAILED"), false);
  assert.equal(invoicePaid("PAYMENT_PENDING"), null);
  assert.equal(invoicePaid(undefined), null);
  const row = subscriptionRow({ status: "ACTIVE", charged_through_date: "2026-12-31", card_id: "ccof:1" }, { status: "PAID" });
  assert.equal(row.square_status, "ACTIVE");
  assert.equal(row.payment_ok, true);
  assert.equal(row.charged_through, "2026-12-31");
  assert.equal(row.square_card_id, "ccof:1");
  assert.equal("payment_ok" in subscriptionRow({ status: "ACTIVE" }, { status: "SCHEDULED" }), false, "pending invoice leaves paid flag alone");
  assert.equal(subscriptionRow({ status: "WEIRD" }).square_status, "PENDING");
  assert.equal(cardSummary({ card_brand: "AMERICAN_EXPRESS", last_4: "1005", exp_month: 3, exp_year: 2029 }), "American Express ending 1005 · exp 03/29");
});

test("readSubscription asks Square for the subscription and newest invoice", async () => {
  const calls = [];
  const fakeFetch = async (url, init) => {
    calls.push([init.method, url, init.headers.Authorization, init.headers["Square-Version"]]);
    if (url.endsWith("/v2/subscriptions/SUB1")) {
      return new Response(JSON.stringify({ subscription: { id: "SUB1", status: "ACTIVE", plan_variation_id: "V30", invoice_ids: ["INV2", "INV1"] } }));
    }
    if (url.endsWith("/v2/invoices/INV2")) {
      return new Response(JSON.stringify({ invoice: { id: "INV2", status: "UNPAID", public_url: "https://squareup.com/pay-invoice/xyz" } }));
    }
    return new Response(JSON.stringify({ errors: [{ code: "NOT_FOUND" }] }), { status: 404 });
  };
  const result = await readSubscription(squareConfig(env(full)), "SUB1", fakeFetch);
  assert.equal(result.row.payment_ok, false);
  assert.equal(result.tier, "t30");
  assert.equal(result.openInvoiceUrl, "https://squareup.com/pay-invoice/xyz");
  assert.equal(calls[0][1], "https://connect.squareupsandbox.com/v2/subscriptions/SUB1");
  assert.equal(calls[0][2], "Bearer token");
  await assert.rejects(() => readSubscription(squareConfig(env(full)), "NOPE", fakeFetch), /NOT_FOUND/);
});
