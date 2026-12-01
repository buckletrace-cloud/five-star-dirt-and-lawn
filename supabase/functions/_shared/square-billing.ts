// Shared Square subscription logic for the BBB Load Log server functions.
// Kept free of Deno-only APIs so it can be tested directly.

export const SQUARE_VERSION = "2026-11-18";

export const TIERS = [
  { id: "t15", name: "Up to 15 users", range: "1–15 users", limit: 15, cents: 1500 },
  { id: "t30", name: "Up to 30 users", range: "16–30 users", limit: 30, cents: 2500 },
  { id: "t50", name: "Up to 50 users", range: "31–50 users", limit: 50, cents: 4000 },
] as const;
export type TierId = (typeof TIERS)[number]["id"];

export function tierById(id: unknown) {
  return TIERS.find(tier => tier.id === id) || null;
}

export type SquareConfig = {
  accessToken: string;
  environment: "sandbox" | "production";
  locationId: string;
  applicationId: string;
  planVariations: Record<TierId, string>;
};

// Reads the Square settings from server secrets. Returns null when anything is missing.
export function squareConfig(env: (name: string) => string | undefined): SquareConfig | null {
  const environment = env("SQUARE_ENVIRONMENT") === "production" ? "production" : "sandbox";
  const config = {
    accessToken: env("SQUARE_ACCESS_TOKEN") || "",
    environment,
    locationId: env("SQUARE_LOCATION_ID") || "",
    applicationId: env("SQUARE_APPLICATION_ID") || "",
    planVariations: {
      t15: env("SQUARE_PLAN_T15") || "",
      t30: env("SQUARE_PLAN_T30") || "",
      t50: env("SQUARE_PLAN_T50") || "",
    },
  } as SquareConfig;
  return config.accessToken && config.locationId && config.applicationId ? config : null;
}

export function plansReady(config: SquareConfig | null) {
  return Boolean(config && TIERS.every(tier => config.planVariations[tier.id]));
}

export function tierForVariation(config: SquareConfig, variationId: unknown): TierId | null {
  return TIERS.find(tier => config.planVariations[tier.id] && config.planVariations[tier.id] === variationId)?.id || null;
}

export class SquareError extends Error {
  status: number;
  codes: string[];
  constructor(status: number, errors: Array<{ code?: string; detail?: string }> = []) {
    super(errors.map(error => error.detail || error.code).filter(Boolean).join(" ") || `Square request failed (${status}).`);
    this.status = status;
    this.codes = errors.map(error => String(error.code || ""));
  }
}

export type FetchLike = (url: string, init: RequestInit) => Promise<Response>;

export async function squareRequest(config: SquareConfig, method: string, path: string, body?: unknown,
  fetchImpl: FetchLike = fetch): Promise<Record<string, any>> {
  const base = config.environment === "production" ? "https://connect.squareup.com" : "https://connect.squareupsandbox.com";
  const response = await fetchImpl(`${base}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
      "Square-Version": SQUARE_VERSION,
      "Content-Type": "application/json",
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new SquareError(response.status, data?.errors);
  return data;
}

// Square signs notifications with base64 HMAC-SHA256 over (notification URL + raw body).
export async function verifySquareSignature(rawBody: string, signature: string | null,
  signatureKey: string, notificationUrl: string): Promise<boolean> {
  if (!signature || !signatureKey || !notificationUrl) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(signatureKey),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const mac = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(notificationUrl + rawBody)));
  const expected = btoa(String.fromCharCode(...mac));
  if (expected.length !== signature.length) return false;
  let difference = 0;
  for (let i = 0; i < expected.length; i++) difference |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
  return difference === 0;
}

const STATUSES = new Set(["PENDING", "ACTIVE", "CANCELED", "DEACTIVATED", "PAUSED"]);

// Paid: true; definitely unpaid: false; still being worked on: null (leave as is).
export function invoicePaid(status: unknown): boolean | null {
  if (status === "PAID" || status === "PARTIALLY_REFUNDED") return true;
  if (["UNPAID", "PARTIALLY_PAID", "FAILED", "CANCELED", "REFUNDED"].includes(String(status))) return false;
  return null;
}

// Turns a Square subscription (and its newest invoice) into the row we store.
export function subscriptionRow(subscription: Record<string, any>, invoice?: Record<string, any> | null) {
  const row: Record<string, unknown> = {
    square_status: STATUSES.has(subscription.status) ? subscription.status : "PENDING",
    charged_through: subscription.charged_through_date || null,
    canceled_date: subscription.canceled_date || null,
    updated_at: new Date().toISOString(),
  };
  if (subscription.card_id) row.square_card_id = subscription.card_id;
  const paid = invoicePaid(invoice?.status);
  if (paid !== null) row.payment_ok = paid;
  return row;
}

export function cardSummary(card: Record<string, any> | undefined) {
  if (!card) return "";
  const brand = String(card.card_brand || "Card").replace(/_/g, " ").toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
  const expiry = card.exp_month && card.exp_year ? ` · exp ${String(card.exp_month).padStart(2, "0")}/${String(card.exp_year).slice(-2)}` : "";
  return `${brand} ending ${card.last_4 || "????"}${expiry}`.slice(0, 100);
}

// Fetches the subscription and its newest invoice from Square and returns the row to store,
// plus the link to pay an open invoice (if any).
export async function readSubscription(config: SquareConfig, subscriptionId: string, fetchImpl: FetchLike = fetch) {
  const { subscription } = await squareRequest(config, "GET", `/v2/subscriptions/${encodeURIComponent(subscriptionId)}`, undefined, fetchImpl);
  const invoiceId = Array.isArray(subscription?.invoice_ids) ? subscription.invoice_ids[0] : "";
  let invoice: Record<string, any> | null = null;
  if (invoiceId) invoice = (await squareRequest(config, "GET", `/v2/invoices/${encodeURIComponent(invoiceId)}`, undefined, fetchImpl)).invoice || null;
  const row = subscriptionRow(subscription, invoice);
  const tier = tierForVariation(config, subscription.plan_variation_id);
  const openInvoiceUrl = invoice && invoicePaid(invoice.status) === false && invoice.public_url ? String(invoice.public_url) : "";
  return { subscription, row, tier, openInvoiceUrl };
}
