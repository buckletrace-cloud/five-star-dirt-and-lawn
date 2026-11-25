import { createHash } from "node:crypto";
import sharp from "sharp";
import { validateGroundContactText } from "./ground-breakers-contact-text.mjs";

const maxPhoto = 2 * 1024 * 1024;
const types = { "image/jpeg": "jpeg", "image/png": "png", "image/webp": "webp" };
const allowed = new Set(["kind", "name", "phone", "email", "address", "body", "captcha", "request_id", "photo"]);
const reply = (status, error) => Response.json(error ? { error } : { submitted: true }, {
  status, headers: { "Cache-Control": "no-store" }
});

async function boundedBody(request, maxRequest) {
  const length = request.headers.get("content-length");
  if (length && (!/^\d+$/.test(length) || Number(length) > maxRequest)) throw new Error("Invalid body size.");
  if (!request.body) throw new Error("Missing body.");
  const reader = request.body.getReader();
  const parts = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxRequest) {
        await reader.cancel();
        throw new Error("Body too large.");
      }
      parts.push(Buffer.from(value));
    }
    return Buffer.concat(parts, total);
  } finally {
    reader.releaseLock();
  }
}

async function sanitizePhoto(file) {
  if (!(file instanceof File) || !Object.hasOwn(types, file.type) || !file.size || file.size > maxPhoto) {
    throw new Error("Invalid photo.");
  }
  const bytes = Buffer.from(await file.arrayBuffer());
  const image = sharp(bytes, { failOn: "warning", limitInputPixels: 40_000_000, animated: true });
  const metadata = await image.metadata();
  if (metadata.format !== types[file.type] || !metadata.width || !metadata.height || (metadata.pages || 1) !== 1) {
    throw new Error("Invalid photo content.");
  }
  const output = await image.rotate().toFormat(metadata.format).toBuffer();
  if (!output.length || output.length > maxPhoto) throw new Error("Photo is too large after processing.");
  return { type: file.type, data: output.toString("base64") };
}

// No HTTP server or provider is configured here. All adapters must be trusted server-side implementations.
async function handleProtectedContact(request, deps, maxPhotos, company) {
  if (request.method !== "POST") return reply(405, "POST is required.");
  const captchaMode = deps.captchaMode === undefined ? "turnstile" : deps.captchaMode;
  if (deps.enabled !== true || typeof deps.reserveAttempt !== "function" ||
      !["turnstile", "none"].includes(captchaMode) ||
      (captchaMode === "turnstile" && typeof deps.verifyCaptcha !== "function") || typeof deps.insertAtomic !== "function") {
    return reply(503, "Online delivery is not configured.");
  }
  try {
    if (await deps.reserveAttempt(request) !== true) return reply(429, "Submissions are temporarily limited.");
  } catch {
    console.error(`${company} contact rate limit unavailable.`);
    return reply(503, "Online delivery is temporarily unavailable.");
  }
  const type = request.headers.get("content-type") || "";
  if (!/^multipart\/form-data\s*;/i.test(type)) return reply(415, "A contact form is required.");
  let form;
  try {
    const body = await boundedBody(request, maxPhotos * maxPhoto + 128 * 1024);
    form = await new Request("http://localhost/", { method: "POST", headers: { "content-type": type }, body }).formData();
  } catch {
    return reply(400, "Invalid or oversized contact form.");
  }
  if ([...form.keys()].some(key => !allowed.has(key))) return reply(400, "Unexpected form field.");
  const scalar = key => {
    const values = form.getAll(key);
    return values.length === 1 && typeof values[0] === "string" ? values[0] : null;
  };
  const fields = ["kind", "name", "phone", "email", "body"];
  const text = Object.fromEntries(fields.map(key => [key, scalar(key)]));
  if (form.has("address")) text.address = scalar("address");
  const valid = validateGroundContactText(text);
  const captcha = scalar("captcha"), requestId = scalar("request_id");
  const files = form.getAll("photo");
  if (!valid.ok || (captchaMode === "turnstile" ? !captcha || captcha.length > 2048 : form.has("captcha")) ||
      !requestId || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId) ||
      files.length > maxPhotos || (text.kind !== "quote" && files.length)) {
    return reply(400, "Invalid contact details or photo selection.");
  }
  if (captchaMode === "turnstile") {
    try {
      if (await deps.verifyCaptcha(captcha) !== true) return reply(403, "Verification failed.");
    } catch {
      console.error(`${company} contact verification unavailable.`);
      return reply(503, "Verification is temporarily unavailable.");
    }
  }
  let photos;
  try {
    photos = [];
    for (const file of files) photos.push(await sanitizePhoto(file));
  } catch {
    return reply(400, "Each photo must be a valid JPEG, PNG or WebP image up to 2 MB.");
  }
  const fingerprint = createHash("sha256").update(JSON.stringify({ text: valid.value, photos })).digest("hex");
  try {
    const result = await deps.insertAtomic({ requestId: requestId.toLowerCase(), fingerprint, text: valid.value, photos });
    if (result === "created" || result === "duplicate") return reply(200);
    if (result === "conflict") return reply(409, "This request ID was already used for different content.");
    throw new Error("Unconfirmed insert.");
  } catch {
    console.error(`${company} contact insert could not be confirmed.`);
    return reply(503, "Could not confirm submission. Retry with the same request ID.");
  }

}

export function handleGroundContact(request, deps = {}) {
  return handleProtectedContact(request, deps, 5, "Ground Breakers");
}

export function handleFiveStarContact(request, deps = {}) {
  return handleProtectedContact(request, deps, 3, "Five Star");
}
