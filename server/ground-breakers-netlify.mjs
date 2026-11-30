import { createClient } from "@supabase/supabase-js";
import { handleGroundRoute } from "./ground-breakers-routes.mjs";
import { groundInboxDependencies } from "./ground-breakers-inbox-adapter.mjs";
import { groundStaffDependencies } from "./ground-breakers-staff.mjs";
import { groundLoginDependencies } from "./ground-breakers-login.mjs";
import { createBbbOwnerVerifier, groundOwnerAccountDependencies } from "./ground-breakers-owner-accounts.mjs";
import { groundContactDependencies } from "./ground-breakers-contact-adapter.mjs";
import { reconcileGroundPhotos } from "./ground-breakers-photo-cleanup.mjs";

// Contact requests carry up to five browser-shrunk photos; everything else stays small.
export const contactBodyLimit = 4718592;
const serviceOptions = { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } };

// Runs one cleanup sweep for abandoned photo uploads and records it.
export async function sweepGroundPhotos(env = process.env, clientFactory = createClient) {
  const client = clientFactory((env.GB_SUPABASE_URL || "").replace(/\/+$/, ""), env.GB_SERVICE_ROLE_KEY || "", serviceOptions);
  await reconcileGroundPhotos(client, env.GB_PRIVATE_BUCKET || "ground-breakers-quote-photos");
  const recorded = await client.rpc("ground_breakers_cleanup_record_sweep");
  if (recorded.error) throw new Error("Cleanup heartbeat unavailable.");
  return true;
}
// Photo submissions require cleanup to have run in the last 30 minutes; if it hasn't, run it now.
async function cleanupReady(env, clientFactory) {
  try {
    const client = clientFactory((env.GB_SUPABASE_URL || "").replace(/\/+$/, ""), env.GB_SERVICE_ROLE_KEY || "", serviceOptions);
    const fresh = await client.rpc("ground_breakers_cleanup_is_fresh");
    if (!fresh.error && fresh.data === true) return true;
    return await sweepGroundPhotos(env, clientFactory);
  } catch {
    console.error("Ground Breakers photo cleanup unavailable.");
    return false;
  }
}

const supabaseUrlPattern = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i;
const reply = (statusCode, body, contentType = "application/json; charset=utf-8") => ({
  statusCode,
  headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Type": contentType },
  body
});

function routeUrl(event) {
  const source = new URL(event.rawUrl || event.path || "/", "https://netlify.invalid");
  if (!event.rawUrl && !source.search) {
    if (typeof event.rawQuery === "string") {
      source.search = event.rawQuery;
    } else {
      const multi = event.multiValueQueryStringParameters || {};
      for (const [name, values] of Object.entries(multi)) {
        if (Array.isArray(values)) for (const value of values) {
          if (typeof value === "string") source.searchParams.append(name, value);
        }
      }
      for (const [name, value] of Object.entries(event.queryStringParameters || {})) {
        if (!Object.hasOwn(multi, name) && typeof value === "string") source.searchParams.append(name, value);
      }
    }
  }
  let pathname = source.pathname;
  for (const prefix of ["/api/ground-breakers", "/.netlify/functions/ground-breakers"]) {
    if (pathname === prefix) pathname = "/";
    else if (pathname.startsWith(`${prefix}/`)) pathname = pathname.slice(prefix.length);
  }
  return new URL(`${pathname}${source.search}`, "https://netlify.invalid");
}

function requestFromEvent(event) {
  const url = routeUrl(event);
  const method = String(event.httpMethod || event.method || "GET").toUpperCase();
  const headers = new Headers();
  for (const [name, value] of Object.entries(event.headers || {})) {
    if (typeof value === "string" && name.toLowerCase() !== "host") headers.set(name, value);
  }
  let body;
  if (!["GET", "HEAD"].includes(method) && typeof event.body === "string") {
    body = Buffer.from(event.body, event.isBase64Encoded === true ? "base64" : "utf8");
    if (body.byteLength > (url.pathname === "/contact" ? contactBodyLimit : 65536)) throw new RangeError("Request body exceeds the function limit.");
    headers.set("content-length", String(body.byteLength));
    headers.delete("transfer-encoding");
  }
  return new Request(url, { method, headers, ...(body ? { body } : {}) });
}

function dependencies(env, gateway, event, createClient) {
  const projectUrl = (env.GB_SUPABASE_URL || "").replace(/\/+$/, "");
  const anonKey = env.GB_SUPABASE_ANON_KEY || "";
  const serviceKey = env.GB_SERVICE_ROLE_KEY || "";
  const pinPepper = env.GB_PIN_PEPPER || "";
  const privateBucket = env.GB_PRIVATE_BUCKET || "ground-breakers-quote-photos";
  const ready = supabaseUrlPattern.test(projectUrl) && !!anonKey.trim() && !!serviceKey.trim();
  if (!ready) return { enabled: false };

  const settings = { enabled: true, projectUrl, anonKey, serviceKey, privateBucket, createClient };
  // Cloudflare Turnstile switches on automatically when both keys are set; otherwise the forms rely on rate limits.
  const turnstile = !!(env.GB_TURNSTILE_SECRET || "").trim() && !!(env.GB_TURNSTILE_SITE_KEY || "").trim();
  let turnstileHostname = "";
  try { turnstileHostname = new URL(env.GB_GATEWAY_ORIGIN || "").hostname; } catch {}
  const staffEnabled = env.GB_RELEASE_APPROVED === "true" && env.GB_STAFF_ENABLED === "true" && pinPepper.length >= 32;
  const inboxEnabled = staffEnabled && env.GB_INBOX_ENABLED === "true";
  const staffAccess = groundStaffDependencies({ ...settings, enabled: staffEnabled,
    pinPepper, timeZone: env.GB_TIME_ZONE });
  const inbox = groundInboxDependencies({ ...settings, enabled: inboxEnabled });
  const ownerVerifier = createBbbOwnerVerifier({
    ownerAuthUrl: env.BBB_OWNER_AUTH_URL,
    ownerAuthPublicKey: env.BBB_OWNER_AUTH_PUBLIC_KEY,
    createClient
  });
  const ownerAccounts = groundOwnerAccountDependencies({ ...settings, enabled: false,
    verifyBbbOwner: ownerVerifier });

  // The inbox block carries its own "enabled" flag, so it goes first and never switches the whole service off.
  return {
    ...inbox,
    enabled: true,
    contact: groundContactDependencies({
      enabled: env.GB_RELEASE_APPROVED === "true" && env.GB_CONTACT_ENABLED === "true",
      captchaMode: turnstile ? "turnstile" : "none", turnstileSecret: env.GB_TURNSTILE_SECRET || "", turnstileHostname,
      projectUrl, serviceKey, privateBucket, createClient,
      reserveAttempt: typeof gateway.reserveContactAttempt === "function" ? () => gateway.reserveContactAttempt() : undefined,
      cleanupReady: () => cleanupReady(env, createClient)
    }),
    login: groundLoginDependencies({ ...settings, enabled: staffEnabled && env.GB_LOGIN_ENABLED === "true",
      pinPepper, createClient, reserveAttempt: typeof gateway.reserveSignInAttempt === "function"
        ? request => gateway.reserveSignInAttempt(request, event) : undefined,
      async reserveAccountAttempt(username) {
        const client = createClient(projectUrl, serviceKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
        });
        const result = await client.rpc("ground_breakers_login_reserve_budget", { p_username: username });
        if (result.error || typeof result.data !== "boolean") throw new Error("Shared sign-in budget unavailable.");
        return result.data;
      } }),
    staffAccess,
    ownerAccounts
  };
}

export async function handleGroundNetlifyEvent(event, { env = process.env, gateway, clientFactory = createClient } = {}) {
  if (typeof gateway?.authorizeIncoming !== "function") {
    return reply(503, JSON.stringify({ error: "Ground Breakers gateway is not configured." }));
  }
  let request;
  try { request = requestFromEvent(event || {}); }
  catch { return reply(413, JSON.stringify({ error: "Request is invalid or too large." })); }
  try {
    if (await gateway.authorizeIncoming(request, event) !== true) {
      return reply(403, JSON.stringify({ error: "Access denied." }));
    }
  } catch {
    console.error("Ground Breakers gateway verification unavailable.");
    return reply(503, JSON.stringify({ error: "Ground Breakers gateway is unavailable." }));
  }
  try {
    const result = await handleGroundRoute(request, dependencies(env, gateway, event, clientFactory));
    const headers = Object.fromEntries(result.headers);
    headers["X-Content-Type-Options"] = "nosniff";
    headers["Cache-Control"] ||= "no-store";
    if (!result.body) return { statusCode: result.status, headers, body: "" };
    const bytes = Buffer.from(await result.arrayBuffer());
    const type = headers["content-type"] || headers["Content-Type"] || "";
    return {
      statusCode: result.status,
      headers,
      body: /^image\/(?:jpeg|png|webp)$/i.test(type) ? bytes.toString("base64") : bytes.toString("utf8"),
      ...( /^image\/(?:jpeg|png|webp)$/i.test(type) ? { isBase64Encoded: true } : {})
    };
  } catch (error) {
    console.error("Ground Breakers Netlify function failed.", error);
    return reply(500, JSON.stringify({ error: "Ground Breakers service is unavailable." }));
  }
}
