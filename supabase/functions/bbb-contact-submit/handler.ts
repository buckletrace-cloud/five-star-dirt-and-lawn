type Contact = {
  company_name: string;
  name: string;
  phone: string;
  email: string;
  subject: string;
  body: string;
};

type Settings = {
  enabled: string;
  turnstileSecret: string;
  turnstileHostname: string;
  supabaseUrl: string;
  serviceKey: string;
};

type Dependencies = {
  settings: Settings;
  verifyFetch: typeof fetch;
  reserveAttempt: () => Promise<boolean>;
  insert: (contact: Contact) => Promise<boolean>;
};

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const reply = (status: number, error?: string) => new Response(
  JSON.stringify(error ? { error } : { submitted: true }),
  { status, headers: { ...cors, "Content-Type": "application/json", "Cache-Control": "no-store" } },
);

async function readJson(request: Request): Promise<unknown> {
  if (!request.body) throw new Error("Missing body");
  const reader = request.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let length = 0;
  let text = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 65536) {
        await reader.cancel();
        throw new Error("Body too large");
      }
      text += decoder.decode(value, { stream: true });
    }
    return JSON.parse(text + decoder.decode());
  } finally {
    reader.releaseLock();
  }
}

function contactFrom(value: unknown): Contact | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const obj = value as Record<string, unknown>;
  const fields = ["company_name", "name", "phone", "email", "subject", "body"] as const;
  if (Object.keys(obj).length !== fields.length || fields.some(field => typeof obj[field] !== "string")) return null;
  const [company_name, name, phone, email, subject, body] = fields.map(field => (obj[field] as string).trim());
  if (!company_name || company_name.length > 200 || !name || name.length > 200 ||
      !subject || subject.length > 200 || !body || body.length > 10000 ||
      body.split(/\s+/).length > 250 ||
      !/^\([0-9]{3}\) [0-9]{3}-[0-9]{4}$/.test(phone) || email.length > 254 ||
      !/^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$/.test(email)) return null;
  return { company_name, name, phone, email, subject, body };
}

export async function handleContact(request: Request, deps: Dependencies): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors });
  if (request.method !== "POST") return reply(405, "POST is required.");
  const { enabled, turnstileSecret, turnstileHostname, supabaseUrl, serviceKey } = deps.settings;
  if (enabled !== "true" || !turnstileSecret.trim() ||
      !/^[a-z0-9](?:[a-z0-9.-]{0,251}[a-z0-9])?$/i.test(turnstileHostname) || !supabaseUrl || !serviceKey) {
    return reply(503, "Contact submission is not configured.");
  }
  try {
    if (!await deps.reserveAttempt()) return reply(429, "Contact submissions are temporarily limited. Try again later.");
  } catch {
    return reply(503, "Contact submission is temporarily unavailable.");
  }
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "")) {
    return reply(415, "JSON is required.");
  }
  let payload: unknown;
  try {
    payload = await readJson(request);
  } catch {
    return reply(400, "Invalid request.");
  }
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return reply(400, "Invalid request.");
  const input = payload as Record<string, unknown>;
  if (Object.keys(input).length !== 2 || typeof input.captcha_response !== "string" ||
      !input.captcha_response.trim() || input.captcha_response.length > 2048) return reply(400, "Verification is required.");
  const contact = contactFrom(input.message);
  if (!contact) return reply(400, "Invalid contact details.");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  try {
    const response = await deps.verifyFetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ response: input.captcha_response, secret: turnstileSecret }),
      signal: controller.signal,
    });
    if (!response.ok) return reply(503, "Verification is unavailable.");
    const result: unknown = await response.json();
    if (!result || typeof result !== "object" || !("success" in result) || result.success !== true ||
        !("hostname" in result) || typeof result.hostname !== "string" ||
        result.hostname.toLowerCase() !== turnstileHostname.toLowerCase() ||
        !("action" in result) || result.action !== "bbb-contact") {
      return reply(403, "Verification failed.");
    }
  } catch {
    return reply(503, "Verification is unavailable.");
  } finally {
    clearTimeout(timer);
  }
  try {
    if (!await deps.insert(contact)) return reply(503, "Could not confirm submission.");
  } catch {
    return reply(503, "Could not confirm submission.");
  }
  return reply(200);
}
