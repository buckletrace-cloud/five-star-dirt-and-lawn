import { createServer } from "node:http";
import { Readable } from "node:stream";
import { handleGroundContact } from "./ground-breakers-contact-handler.mjs";
import { handleGroundStaffRoute } from "./ground-breakers-staff.mjs";
import { handleGroundLogin } from "./ground-breakers-login.mjs";
import { handleGroundOwnerAccounts } from "./ground-breakers-owner-accounts.mjs";
import { handleGroundOwnerDelete } from "./ground-breakers-owner-delete.mjs";

const uuid = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const response = (status, data) => Response.json(data, { status, headers: { "Cache-Control": "no-store" } });

async function smallBody(request) {
  if (!request.body) throw new Error("Missing body.");
  const reader = request.body.getReader(), chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > 1024) { await reader.cancel(); throw new Error("Body too large."); }
      chunks.push(Buffer.from(value));
    }
    return Buffer.concat(chunks).toString("utf8");
  } finally { reader.releaseLock(); }
}

export async function handleGroundRoute(request, deps = {}) {
  const url = new URL(request.url);
  if (deps.enabled !== true) return response(503, { error: "Ground Breakers service is not configured." });
  if (url.pathname === "/contact" && request.method === "POST") return handleGroundContact(request, deps.contact);
  if (url.pathname === "/auth/sign-in" && request.method === "POST") return handleGroundLogin(request, deps.login);
  if ((url.pathname === "/owner/accounts" && request.method === "GET") ||
      (url.pathname === "/owner/accounts/suspend" && request.method === "POST")) return handleGroundOwnerAccounts(request, deps.ownerAccounts);
  if ((url.pathname === "/owner/records" && request.method === "GET") ||
      (url.pathname === "/owner/records/delete" && request.method === "POST")) return handleGroundOwnerDelete(request, deps.ownerDelete);
  if (url.pathname.startsWith("/staff/")) return handleGroundStaffRoute(request, deps.staffAccess);
  if (typeof deps.verifyIdentity !== "function" || !deps.inbox ||
      typeof deps.inbox.list !== "function" || typeof deps.inbox.setRead !== "function" ||
      typeof deps.inbox.photo !== "function") return response(503, { error: "Inbox is not configured." });
  const auth = request.headers.get("authorization") || "";
  const match = /^Bearer ([^\s]{1,8192})$/.exec(auth);
  if (!match) return response(401, { error: "Sign-in required." });
  let identity;
  try { identity = await deps.verifyIdentity(match[1]); }
  catch {
    console.error("Ground Breakers identity verification unavailable.");
    return response(503, { error: "Sign-in verification is unavailable." });
  }
  if (!identity || identity.verified !== true || identity.company !== "ground-breakers" ||
      !["owner", "foreman", "admin"].includes(identity.role) ||
      typeof identity.id !== "string" || !new RegExp(`^${uuid}$`, "i").test(identity.id)) {
    return response(403, { error: "Access denied." });
  }
  try {
    if (url.pathname === "/inbox" && request.method === "GET") {
      const kind = url.searchParams.get("kind");
      if (!["message", "quote"].includes(kind)) return response(400, { error: "Select messages or quotes." });
      const result = await deps.inbox.list(match[1], kind);
      if (!result || !Array.isArray(result.entries) || !Number.isSafeInteger(result.unread) || result.unread < 0) throw new Error("Invalid inbox result.");
      const entries = result.entries.map(({ id, name, phone, email, address, body, created_at, is_read, photo_count }) =>
        ({ id, name, phone, email, address, body, created_at, is_read, photo_count }));
      return response(200, { entries, unread: result.unread });
    }
    const read = new RegExp(`^/inbox/(${uuid})/read$`, "i").exec(url.pathname);
    if (read && request.method === "PATCH") {
      const contentLength = request.headers.get("content-length");
      if (!contentLength || !/^\d+$/.test(contentLength) || Number(contentLength) > 1024 ||
          !/^application\/json(?:\s*;|$)/i.test(request.headers.get("content-type") || "")) {
        return response(400, { error: "Invalid read status." });
      }
      let payload;
      try { payload = JSON.parse(await smallBody(request)); } catch { return response(400, { error: "Invalid read status." }); }
      if (!payload || Array.isArray(payload) || Object.keys(payload).length !== 1 || typeof payload.is_read !== "boolean") {
        return response(400, { error: "Invalid read status." });
      }
      if (await deps.inbox.setRead(match[1], read[1], payload.is_read) !== true) return response(404, { error: "Request not found." });
      return response(200, { updated: true });
    }
    const photo = new RegExp(`^/inbox/(${uuid})/photos/([0-4])$`, "i").exec(url.pathname);
    if (photo && request.method === "GET") {
      const result = await deps.inbox.photo(match[1], photo[1], Number(photo[2]));
      if (!result) return response(404, { error: "Photo not found." });
      if (!(result.bytes instanceof Uint8Array) || result.bytes.byteLength === 0 || result.bytes.byteLength > 2097152 ||
          !["image/jpeg", "image/png", "image/webp"].includes(result.type)) throw new Error("Invalid photo result.");
      return new Response(result.bytes, { headers: {
        "Content-Type": result.type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox", "Content-Disposition": "inline"
      } });
    }
    return response(404, { error: "Not found." });
  } catch {
    console.error("Ground Breakers inbox request failed.");
    return response(503, { error: "Inbox is temporarily unavailable." });
  }
}

// No listener starts until the host explicitly calls listen; defaults always deny requests.
export function createGroundHttpServer(deps = {}) {
  return createServer(async (req, res) => {
    try {
      if (deps.enabled === true) {
        if (typeof deps.authorizeIncoming !== "function") {
          res.writeHead(503, { "Cache-Control": "no-store" }); return res.end();
        }
        let allowed;
        try { allowed = await deps.authorizeIncoming(req); }
        catch {
          console.error("Ground Breakers gateway verification unavailable.");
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
      const result = await handleGroundRoute(new Request(url, options), deps);
      res.writeHead(result.status, Object.fromEntries(result.headers));
      if (!result.body) return res.end();
      Readable.fromWeb(result.body).on("error", () => res.destroy()).pipe(res);
    } catch {
      console.error("Ground Breakers server request failed.");
      if (!res.headersSent) res.writeHead(500, { "Cache-Control": "no-store" });
      res.end();
    }
  });
}
