export function groundBreakersBrowserConfig() {
  const config = {
    apiBase: "/api/ground-breakers",
    ownerAccess: false,
    login: false,
    staff: false,
    driverLinking: false,
    submit: false,
    inbox: false
  };
  return `(function(){\n  let session = null;\n  const config = ${JSON.stringify(config)};\n  config.getAccessToken = async function() {\n    if (!session || session.expires_at * 1000 <= Date.now()) { session = null; throw new Error("Ground Breakers sign-in has expired."); }\n    return session.access_token;\n  };\n  config.setSession = async function(access_token, expires_at) {\n    if (typeof access_token !== "string" || !access_token || !Number.isSafeInteger(expires_at) || expires_at * 1000 <= Date.now()) throw new Error("Invalid Ground Breakers session.");\n    session = { access_token, expires_at };\n  };\n  config.clearSession = async function() { session = null; };\n  window.GROUND_BREAKERS_LIVE_CONFIG = config;\n  window.GROUND_BREAKERS_OWNER_ACCOUNTS_CONFIG = { enabled: false, apiBase: config.apiBase };\n})();\n`;
}
