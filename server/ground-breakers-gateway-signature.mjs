const encoder = new TextEncoder();
const hex = bytes => Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, "0")).join("");

export async function groundGatewaySignature(secret, request, ip, timestamp, nonce) {
  const url = new URL(request.url);
  const body = await request.clone().arrayBuffer();
  const digest = hex(await crypto.subtle.digest("SHA-256", body));
  const payload = JSON.stringify([request.method, url.pathname, url.search,
    request.headers.get("authorization") || "", request.headers.get("content-type") || "",
    ip, timestamp, nonce, digest]);
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return hex(await crypto.subtle.sign("HMAC", key, encoder.encode(payload)));
}
