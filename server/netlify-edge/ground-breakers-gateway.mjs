import { groundGatewaySignature } from "../ground-breakers-gateway-signature.mjs";

const reply = (status, error) => new Response(JSON.stringify({ error }), {
  status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" }
});

async function readBody(request, limit) {
  if (!request.body) return undefined;
  const reader = request.body.getReader(), chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) { await reader.cancel(); throw new RangeError("Request is too large."); }
      chunks.push(value);
    }
    const body = new Uint8Array(length);
    let offset = 0;
    for (const chunk of chunks) { body.set(chunk, offset); offset += chunk.byteLength; }
    return body;
  } finally { reader.releaseLock(); }
}

export default async function groundBreakersGateway(request, context) {
  const secret = Deno.env.get("GB_GATEWAY_SECRET") || "";
  const origin = Deno.env.get("GB_GATEWAY_ORIGIN") || "";
  if (Deno.env.get("GB_GATEWAY_ENABLED") !== "true" || secret.length < 32 ||
      !/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(origin) || !context.ip) {
    return reply(503, "Ground Breakers gateway is not configured.");
  }
  const source = new URL(request.url);
  if (source.origin !== origin) return reply(403, "Access denied.");
  const prefix = "/api/ground-breakers";
  if (!source.pathname.startsWith(`${prefix}/`)) return reply(404, "Not found.");
  let body;
  const limit = source.pathname === `${prefix}/contact` ? 4718592 : 65536;
  try { body = ["GET", "HEAD"].includes(request.method) ? undefined : await readBody(request, limit); }
  catch (error) {
    if (error instanceof RangeError) return reply(413, "Request is too large.");
    console.error("Ground Breakers gateway request could not be read.");
    return reply(400, "Invalid request.");
  }
  const headers = new Headers(request.headers);
  for (const name of ["host", "content-length", "connection", "transfer-encoding",
    "x-gb-gateway-ip", "x-gb-gateway-time", "x-gb-gateway-nonce", "x-gb-gateway-signature"]) headers.delete(name);
  const path = source.pathname.slice(prefix.length);
  const normalized = new Request(`https://gateway.invalid${path}${source.search}`,
    { method: request.method, headers, ...(body ? { body } : {}) });
  const timestamp = String(Date.now());
  const nonce = crypto.randomUUID().replaceAll("-", "");
  const signature = await groundGatewaySignature(secret, normalized, context.ip, timestamp, nonce);
  headers.set("x-gb-gateway-ip", context.ip);
  headers.set("x-gb-gateway-time", timestamp);
  headers.set("x-gb-gateway-nonce", nonce);
  headers.set("x-gb-gateway-signature", signature);
  const target = new URL(`/.netlify/functions/ground-breakers${path}${source.search}`, source.origin);
  return fetch(target, { method: request.method, headers, redirect: "manual", ...(body ? { body } : {}) });
}

export const config = {
  path: "/api/ground-breakers/*",
  rateLimit: { windowLimit: 120, windowSize: 60, aggregateBy: ["ip", "domain"] }
};
