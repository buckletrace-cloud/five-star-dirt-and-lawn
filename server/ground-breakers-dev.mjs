// TEST-ONLY runner: serves the app and the Ground Breakers API for one Supabase TEST project.
// Not a production host: rate limits are in-memory and there is no real gateway.
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { createClient as supabaseClient } from "@supabase/supabase-js";
import { createGroundBreakersHost } from "./ground-breakers-host.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".css": "text/css; charset=utf-8",
  ".png": "image/png", ".jpg": "image/jpeg" };
const assets = new Set(["index.html", "styles.css", "app.js", "five-star-config.js", "dirtworks-config.js", "owner-dashboard.js",
  "bbb-contact.js", "bbb-owner-customers.js", "ground-breakers.js", "turnstile-widget.js", "ground-breakers-live.js",
  "ground-breakers-owner-accounts.js", "ground-breakers-owner-delete.js", "five-star-private-quotes.js", "five-star-logo.png",
  "ground-breakers-logo.png", "ground-breakers-scene.png", "bbb-logistics-header.png", "bbb-page-background.jpg"]);

function limiter(max, windowMs) {
  const hits = new Map();
  return async request => {
    const key = request.socket?.remoteAddress || "local", now = Date.now();
    const recent = (hits.get(key) || []).filter(time => now - time < windowMs);
    if (recent.length >= max) return false;
    recent.push(now); hits.set(key, recent);
    return true;
  };
}

function browserConfig({ projectUrl, anonKey }) {
  return `(() => {
  const key = "gbDevSession";
  const read = () => { try { return JSON.parse(sessionStorage.getItem(key) || "null"); } catch { return null; } };
  window.GROUND_BREAKERS_LIVE_CONFIG = {
    apiBase: "/ground-api", ownerAccess: true, login: true, staff: true, driverLinking: true, submit: false, inbox: false,
    projectUrl: ${JSON.stringify(projectUrl)}, anonKey: ${JSON.stringify(anonKey)},
    async getAccessToken() {
      const session = read();
      if (!session || session.expires_at * 1000 <= Date.now()) throw new Error("Ground Breakers sign-in has expired.");
      return session.access_token;
    },
    async setSession(access_token, expires_at) { sessionStorage.setItem(key, JSON.stringify({ access_token, expires_at })); },
    async clearSession() { sessionStorage.removeItem(key); }
  };
})();
`;
}

export async function startGroundBreakersDev(env = process.env, { createClient = supabaseClient, log = console.log } = {}) {
  const projectUrl = (env.GB_PROJECT_URL || "").replace(/\/+$/, "");
  const settings = { projectUrl, anonKey: env.GB_ANON_KEY, serviceKey: env.GB_SERVICE_KEY, pinPepper: env.GB_PIN_PEPPER };
  for (const [name, value] of Object.entries({ GB_PROJECT_URL: projectUrl, GB_ANON_KEY: settings.anonKey,
    GB_SERVICE_KEY: settings.serviceKey, GB_PIN_PEPPER: settings.pinPepper })) {
    if (!value) throw new Error(`Set ${name} first.`);
  }
  if (settings.pinPepper.length < 32) throw new Error("GB_PIN_PEPPER must be at least 32 characters.");
  const config = await readFile(path.join(root, "five-star-config.js"), "utf8");
  const bbbOwnerAuthUrl = env.BBB_OWNER_AUTH_URL || /url:\s*"([^"]+)"/.exec(config)?.[1];
  const bbbOwnerAuthPublicKey = env.BBB_OWNER_AUTH_PUBLIC_KEY || /anonKey:\s*"([^"]+)"/.exec(config)?.[1];
  const host = createGroundBreakersHost({
    enabled: true, ...settings, createClient, contactEnabled: false, staffEnabled: true, loginEnabled: true,
    staffTimeZone: env.GB_TIMEZONE || "America/Chicago", bbbOwnerAuthUrl, bbbOwnerAuthPublicKey,
    gateway: { authorizeIncoming: async () => true, reserveSignInAttempt: limiter(20, 60_000), reserveOwnerAttempt: limiter(60, 60_000) }
  });
  const api = await host.start({ port: 0 });
  const script = browserConfig(settings);
  const web = createServer(async (req, res) => {
    try {
      const url = new URL(req.url || "/", "http://127.0.0.1");
      if (url.pathname.startsWith("/ground-api/")) {
        const body = ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(await req.toArray());
        const headers = { ...req.headers }; delete headers.host; delete headers["content-length"];
        const upstream = await fetch(`http://127.0.0.1:${api.port}${url.pathname.slice("/ground-api".length)}${url.search}`,
          { method: req.method, headers, body });
        res.writeHead(upstream.status, Object.fromEntries(upstream.headers));
        if (upstream.status >= 400) log(`${req.method} ${url.pathname} -> ${upstream.status}`);
        return res.end(Buffer.from(await upstream.arrayBuffer()));
      }
      if (req.method !== "GET") { res.writeHead(405); return res.end(); }
      if (url.pathname === "/__gb-dev-config.js") {
        res.writeHead(200, { "Content-Type": types[".js"], "Cache-Control": "no-store" }); return res.end(script);
      }
      const name = url.pathname === "/" ? "index.html" : url.pathname.slice(1);
      if (!assets.has(name)) { res.writeHead(404); return res.end("Not found"); }
      let content = await readFile(path.join(root, name));
      if (name === "index.html") {
        content = Buffer.from(content.toString("utf8").replace('<script src="ground-breakers-live.js"></script>',
          '<script src="/__gb-dev-config.js"></script>\n  <script src="ground-breakers-live.js"></script>'));
      }
      res.writeHead(200, { "Content-Type": types[path.extname(name)] || "application/octet-stream", "Cache-Control": "no-store" });
      res.end(content);
    } catch (error) {
      log("Request failed:", error.message);
      if (!res.headersSent) res.writeHead(500);
      res.end();
    }
  });
  const port = Number(env.PORT || 8787);
  await new Promise((resolve, reject) => { web.once("error", reject); web.listen(port, "127.0.0.1", resolve); });
  const address = web.address();
  log(`Ground Breakers TEST runner ready: http://127.0.0.1:${address.port}/  (project ${projectUrl})`);
  return { port: address.port, async stop() { await new Promise(resolve => web.close(resolve)); await host.stop(); } };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  startGroundBreakersDev().catch(error => { console.error(error.message); process.exit(1); });
}
