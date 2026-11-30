import { createHmac, timingSafeEqual } from "node:crypto";
import { isIP } from "node:net";
import { createClient } from "@supabase/supabase-js";
import { groundGatewaySignature } from "./ground-breakers-gateway-signature.mjs";

export function createGroundNetlifyGateway(env = process.env, clientFactory = createClient) {
  const secret = env.GB_GATEWAY_SECRET || "";
  const url = (env.GB_SUPABASE_URL || "").replace(/\/+$/, "");
  const serviceKey = env.GB_SERVICE_ROLE_KEY || "";
  if (env.GB_GATEWAY_ENABLED !== "true" || secret.length < 32 ||
      !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(url) || !serviceKey.trim()) return undefined;
  const client = clientFactory(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
  });
  let verifiedIp = null;
  return {
    async authorizeIncoming(request) {
      const ip = request.headers.get("x-gb-gateway-ip") || "";
      const timestamp = request.headers.get("x-gb-gateway-time") || "";
      const nonce = request.headers.get("x-gb-gateway-nonce") || "";
      const signature = request.headers.get("x-gb-gateway-signature") || "";
      if (!isIP(ip) || !/^\d{13}$/.test(timestamp) || Math.abs(Date.now() - Number(timestamp)) > 30000 ||
          !/^[0-9a-f]{32}$/.test(nonce) || !/^[0-9a-f]{64}$/.test(signature)) return false;
      const expected = await groundGatewaySignature(secret, request, ip, timestamp, nonce);
      if (!timingSafeEqual(Buffer.from(signature, "hex"), Buffer.from(expected, "hex"))) return false;
      const result = await client.rpc("ground_breakers_gateway_reserve_nonce", { p_nonce: nonce });
      if (result.error || typeof result.data !== "boolean") throw new Error("Gateway replay protection unavailable.");
      if (!result.data) return false;
      verifiedIp = ip;
      return true;
    },
    // Public Contact Us / Get Quote: 5 per visitor per 10 minutes, then a shared cap for everyone.
    async reserveContactAttempt() {
      if (!verifiedIp) throw new Error("Gateway identity unavailable.");
      const digest = createHmac("sha256", secret).update(`ground-breakers-contact-ip:${verifiedIp}`).digest("hex");
      const visitor = await client.rpc("ground_breakers_contact_reserve_visitor", { p_visitor: digest });
      if (visitor.error || typeof visitor.data !== "boolean") throw new Error("Visitor contact protection unavailable.");
      if (!visitor.data) return false;
      const shared = await client.rpc("ground_breakers_contact_reserve_attempt");
      if (shared.error || typeof shared.data !== "boolean") throw new Error("Contact budget unavailable.");
      return shared.data;
    },
    async reserveSignInAttempt() {
      if (!verifiedIp) throw new Error("Gateway identity unavailable.");
      const digest = createHmac("sha256", secret).update(`ground-breakers-ip:${verifiedIp}`).digest("hex");
      const result = await client.rpc("ground_breakers_gateway_reserve_visitor", { p_visitor: digest });
      if (result.error || typeof result.data !== "boolean") throw new Error("Visitor sign-in protection unavailable.");
      return result.data;
    }
  };
}
