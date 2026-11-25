// This adapter is not mounted as an endpoint. The caller must provide a trusted gateway limiter.
export function groundContactDependencies({ enabled, siteKey, captchaApiKey, projectUrl, serviceKey,
  reserveAttempt, createClient, verifyFetch = fetch } = {}) {
  const ready = enabled === true && typeof siteKey === "string" && !!siteKey.trim() &&
    typeof captchaApiKey === "string" && !!captchaApiKey.trim() &&
    typeof projectUrl === "string" && /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(projectUrl) &&
    typeof serviceKey === "string" && !!serviceKey.trim() &&
    typeof reserveAttempt === "function" && typeof createClient === "function" && typeof verifyFetch === "function";
  if (!ready) return { enabled: false };
  return {
    enabled: true,
    reserveAttempt,
    async verifyCaptcha(token) {
      const response = await verifyFetch("https://global.frcapi.com/api/v2/captcha/siteverify", {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-API-Key": captchaApiKey },
        body: JSON.stringify({ response: token, sitekey: siteKey }),
        signal: AbortSignal.timeout(10000)
      });
      if (!response.ok) throw new Error("Verification provider unavailable.");
      const result = await response.json();
      return result?.success === true;
    },
    async insertAtomic(record) {
      const client = createClient(projectUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      });
      const { data, error } = await client.rpc("ground_breakers_insert_request", {
        p_id: record.requestId, p_fingerprint: record.fingerprint,
        p_text: record.text, p_photos: record.photos
      });
      if (error || !["created", "duplicate", "conflict"].includes(data)) {
        throw new Error("Contact persistence unavailable.");
      }
      return data;
    }
  };
}
