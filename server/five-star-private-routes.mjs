import { handleFiveStarContact } from "./ground-breakers-contact-handler.mjs";
import { createServer } from "node:http";
import { Readable } from "node:stream";

const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const reply = (status, data) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

export async function handleFiveStarPrivateRoute(request, deps = {}) {
  if (deps.enabled !== true) return reply(503, { error: "Five Star service is not configured." });
  const url = new URL(request.url);
  if (url.pathname === "/cleanup-health" && request.method === "GET") {
    try {
      if (typeof deps.cleanupReady === "function" && await deps.cleanupReady() === true) return reply(200, { ready: true });
    } catch { console.error("Five Star cleanup health unavailable."); }
    return reply(503, { ready: false });
  }
  if (url.pathname === "/contact" && request.method === "POST") return handleFiveStarContact(request, deps.contact);
  const match = new RegExp(`^/photos/(${uuid})(?:/([0-2]))?$`, "i").exec(url.pathname);
  if (!match || request.method !== "GET") return reply(404, { error: "Not found." });
  if (!deps.photos || typeof deps.photos.list !== "function" || typeof deps.photos.get !== "function" ||
      typeof deps.verifyIdentity !== "function") return reply(503, { error: "Photo access is not configured." });
  const auth = /^Bearer ([^\s]{1,8192})$/.exec(request.headers.get("authorization") || "");
  if (!auth) return reply(401, { error: "Sign-in required." });
  try {
    if (await deps.verifyIdentity(auth[1]) !== true) return reply(403, { error: "Access denied." });
    if (match[2] === undefined) {
      const positions = await deps.photos.list(auth[1], match[1]);
      if (!Array.isArray(positions) || positions.some(p => !Number.isInteger(p) || p < 0 || p > 2) ||
          new Set(positions).size !== positions.length) throw new Error("Invalid photo list.");
      return reply(200, { positions });
    }
    const photo = await deps.photos.get(auth[1], match[1], Number(match[2]));
    if (!photo) return reply(404, { error: "Photo not found." });
    if (!(photo.bytes instanceof Uint8Array) || !photo.bytes.byteLength || photo.bytes.byteLength > 2097152 ||
        !["image/jpeg", "image/png", "image/webp"].includes(photo.type)) throw new Error("Invalid photo.");
    return new Response(photo.bytes, { headers: {
      "Content-Type": photo.type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; sandbox", "Content-Disposition": "inline"
    } });
  } catch {
    console.error("Five Star photo request failed.");
    return reply(503, { error: "Photo access is temporarily unavailable." });
  }
}

export function fiveStarPhotoDependencies({ enabled, projectUrl, anonKey, serviceKey, privateBucket, createClient } = {}) {
  if (enabled !== true || !/^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(projectUrl || "") ||
      typeof anonKey !== "string" || !anonKey.trim() || typeof serviceKey !== "string" || !serviceKey.trim() ||
      privateBucket !== "Quote Photos" || typeof createClient !== "function") return { enabled: false };
  const userClient = token => createClient(projectUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    global: { headers: { Authorization: `Bearer ${token}` } }
  });
  return {
    enabled: true,
    async verifyIdentity(token) {
      const client = userClient(token);
      const user = await client.auth.getUser(token);
      if (user.error) {
        if (user.error.status === 401 || user.error.status === 403) return false;
        throw new Error("Identity provider unavailable.");
      }

      if (!user.data?.user?.id) return false;
      const membership = await client.from("five_star_admins").select("user_id")
        .eq("user_id", user.data.user.id).maybeSingle();
      if (membership.error) throw new Error("Membership lookup unavailable.");
      return membership.data?.user_id === user.data.user.id;
    },
    photos: {
      async list(token, id) {
        const result = await userClient(token).from("five_star_quote_photo_objects")
          .select("position").eq("request_id", id).order("position");
        if (result.error || !Array.isArray(result.data)) throw new Error("Photo lookup unavailable.");
        return result.data.map(row => row.position);
      },
      async get(token, id, position) {
        const result = await userClient(token).from("five_star_quote_photo_objects")
          .select("object_key,mime_type").eq("request_id", id).eq("position", position).maybeSingle();
        if (result.error) throw new Error("Photo lookup unavailable.");
        if (!result.data) return null;
        const service = createClient(projectUrl, serviceKey, {
          auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false }
        });
        const bucket = await service.storage.getBucket(privateBucket);
        if (bucket.error || !bucket.data || bucket.data.public !== false) throw new Error("Photo storage is not private.");
        const file = await service.storage.from(privateBucket).download(result.data.object_key);
        if (file.error || !file.data || file.data.size > 2097152) throw new Error("Photo download unavailable.");
        return { type: result.data.mime_type, bytes: new Uint8Array(await file.data.arrayBuffer()) };
      }
    }
  };
}

export function createFiveStarPrivateServer(deps = {}) {
  return createServer(async (req, res) => {
    try {
      if (deps.enabled === true) {
        if (typeof deps.authorizeIncoming !== "function") {
          res.writeHead(503, { "Cache-Control": "no-store" }); return res.end();
        }
        let allowed;
        try { allowed = await deps.authorizeIncoming(req); }
        catch {
          console.error("Five Star gateway verification unavailable.");
          res.writeHead(503, { "Cache-Control": "no-store" }); return res.end();
        }
        if (allowed !== true) { res.writeHead(403, { "Cache-Control": "no-store" }); return res.end(); }
      }
      const url = new URL(req.url || "/", "http://localhost");
      if (url.origin !== "http://localhost") throw new Error("Invalid URL.");
      const options = { method: req.method, headers: req.headers };
      if (!["GET", "HEAD"].includes(req.method)) {
        options.body = Readable.toWeb(req);
        options.duplex = "half";
      }
      const result = await handleFiveStarPrivateRoute(new Request(url, options), deps);
      res.writeHead(result.status, Object.fromEntries(result.headers));
      if (!result.body) return res.end();
      Readable.fromWeb(result.body).on("error", () => res.destroy()).pipe(res);
    } catch {
      console.error("Five Star server request failed.");
      if (!res.headersSent) res.writeHead(500, { "Cache-Control": "no-store" });
      res.end();
    }
  });
}
