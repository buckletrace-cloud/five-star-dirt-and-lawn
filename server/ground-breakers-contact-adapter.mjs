import { randomUUID } from "node:crypto";

// The caller must provide a trusted limiter and a running, durable cleanup reconciler.
export function groundContactDependencies({ enabled, siteKey, captchaApiKey, projectUrl, serviceKey,
  privateBucket, reserveAttempt, cleanupReady, createClient, verifyFetch = fetch } = {}) {
  const ready = enabled === true && typeof siteKey === "string" && !!siteKey.trim() &&
    typeof captchaApiKey === "string" && !!captchaApiKey.trim() &&
    typeof projectUrl === "string" && /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(projectUrl) &&
    typeof serviceKey === "string" && !!serviceKey.trim() &&
    typeof privateBucket === "string" && /^[a-z0-9][a-z0-9-]{2,62}$/.test(privateBucket) &&
    typeof reserveAttempt === "function" && typeof cleanupReady === "function" &&
    typeof createClient === "function" && typeof verifyFetch === "function";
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
      if (await cleanupReady() !== true) throw new Error("Photo cleanup is unavailable.");
      const client = createClient(projectUrl, serviceKey, {
        auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
      });
      const bucket = client.storage.from(privateBucket);
      if (record.photos.length) {
        const { data, error } = await client.storage.getBucket(privateBucket);
        if (error || !data || data.public !== false) throw new Error("Private photo storage unavailable.");
      }
      const attempt = randomUUID();
      const metadata = record.photos.map((photo, index) => ({
        type: photo.type, key: `ground-breakers/${attempt}/${index}`
      }));
      const started = await client.rpc("ground_breakers_begin_attempt", {
        p_attempt: attempt, p_request: record.requestId, p_fingerprint: record.fingerprint, p_count: metadata.length
      });
      if (started.error) throw new Error("Could not register photo cleanup.");
      try {
        for (let i = 0; i < metadata.length; i++) {
          const result = await bucket.upload(metadata[i].key, Buffer.from(record.photos[i].data, "base64"), {
            contentType: metadata[i].type, upsert: false
          });
          if (result.error) throw new Error("Photo upload failed.");
        }
      } catch {
        const abandoned = await client.rpc("ground_breakers_abandon_attempt", { p_attempt: attempt });
        if (abandoned.error || abandoned.data !== true) throw new Error("Photo cleanup could not be confirmed.");
        if (metadata.length) {
          const removed = await bucket.remove(metadata.map(photo => photo.key));
          if (removed.error) throw new Error("Photo cleanup is pending.");
        }
        throw new Error("Photo upload failed.");
      }
      // An uncertain finalization is never cleaned here: it may already have committed.
      const { data, error } = await client.rpc("ground_breakers_insert_request", {
        p_attempt: attempt, p_id: record.requestId, p_fingerprint: record.fingerprint,
        p_text: record.text, p_photos: metadata
      });
      if (error || !["created", "duplicate", "conflict"].includes(data)) throw new Error("Contact persistence unavailable.");
      if (data !== "created" && metadata.length) {
        const removed = await bucket.remove(metadata.map(photo => photo.key));
        if (removed.error) throw new Error("Photo cleanup is pending.");
      }
      return data;
    }
  };
}
