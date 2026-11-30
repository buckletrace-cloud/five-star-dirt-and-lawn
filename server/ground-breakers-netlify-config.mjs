export function isPublicKey(key) {
  if (/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) return true;
  const parts = key.split(".");
  if (parts.length !== 3 || !parts.every(part => /^[A-Za-z0-9_-]+$/.test(part))) return false;
  try { return JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"))?.role === "anon"; }
  catch { return false; }
}

export function groundBreakersBrowserConfig(env = process.env) {
  const projectUrl = (env.GB_SUPABASE_URL || "").replace(/\/+$/, "");
  const anonKey = env.GB_SUPABASE_ANON_KEY || "";
  const serviceKey = env.GB_SERVICE_ROLE_KEY || "";
  const origin = env.GB_GATEWAY_ORIGIN || "";
  let timeZoneReady = false;
  if (typeof env.GB_TIME_ZONE === "string" && env.GB_TIME_ZONE.length > 0 && env.GB_TIME_ZONE.length <= 100) {
    try { new Intl.DateTimeFormat("en", { timeZone: env.GB_TIME_ZONE }); timeZoneReady = true; }
    catch { console.error("Ground Breakers operating timezone is invalid."); }
  }
  const ready = env.GB_RELEASE_APPROVED === "true" && env.GB_GATEWAY_ENABLED === "true" &&
    /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(projectUrl) &&
    /^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin) && isPublicKey(anonKey) &&
    !!serviceKey.trim() && anonKey !== serviceKey && (env.GB_PIN_PEPPER || "").length >= 32 &&
    (env.GB_GATEWAY_SECRET || "").length >= 32 && timeZoneReady;
  const staff = ready && env.GB_STAFF_ENABLED === "true";
  const login = staff && env.GB_LOGIN_ENABLED === "true";
  const config = {
    apiBase: "/api/ground-breakers",
    ownerAccess: login && env.GB_OWNER_ACCESS_ENABLED === "true",
    login,
    staff,
    driverLinking: staff && env.GB_DRIVER_LINKING_ENABLED === "true",
    submit: ready && env.GB_CONTACT_ENABLED === "true",
    captchaMode: (env.GB_TURNSTILE_SECRET || "").trim() && (env.GB_TURNSTILE_SITE_KEY || "").trim() ? "turnstile" : "none",
    ...((env.GB_TURNSTILE_SECRET || "").trim() && (env.GB_TURNSTILE_SITE_KEY || "").trim()
      ? { captchaSiteKey: env.GB_TURNSTILE_SITE_KEY.trim() } : {}),
    inbox: staff && env.GB_INBOX_ENABLED === "true",
    projectUrl: ready ? projectUrl : "",
    anonKey: ready ? anonKey : ""
  };
  return `(function(){\n  let session = null;\n  const config = ${JSON.stringify(config)};\n  config.getAccessToken = async function() {\n    if (!session || session.expires_at * 1000 <= Date.now()) { session = null; throw new Error("Ground Breakers sign-in has expired."); }\n    return session.access_token;\n  };\n  config.setSession = async function(access_token, expires_at) {\n    if (typeof access_token !== "string" || !access_token || !Number.isSafeInteger(expires_at) || expires_at * 1000 <= Date.now()) throw new Error("Invalid Ground Breakers session.");\n    session = { access_token, expires_at };\n  };\n  config.clearSession = async function() { session = null; };\n  window.GROUND_BREAKERS_LIVE_CONFIG = config;\n  window.GROUND_BREAKERS_OWNER_ACCOUNTS_CONFIG = { enabled: false, apiBase: config.apiBase };\n})();\n`;
}
