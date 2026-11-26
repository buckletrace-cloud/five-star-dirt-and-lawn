const http = require("node:http");
const fs = require("node:fs/promises");
const path = require("node:path");

const root = path.resolve(__dirname, "..");
const assets = new Map([
  ["/index.html", "text/html; charset=utf-8"],
  ["/styles.css", "text/css; charset=utf-8"],
  ["/app.js", "text/javascript; charset=utf-8"],
  ["/bbb-load-portal.js", "text/javascript; charset=utf-8"],
  ["/bbb-load-records.js", "text/javascript; charset=utf-8"],
  ["/bbb-contact.js", "text/javascript; charset=utf-8"],
  ["/bbb-owner-customers.js", "text/javascript; charset=utf-8"],
  ["/ground-breakers.js", "text/javascript; charset=utf-8"],
  ["/ground-breakers-live.js", "text/javascript; charset=utf-8"],
  ["/ground-breakers-owner-accounts.js", "text/javascript; charset=utf-8"],
  ["/ground-breakers-owner-delete.js", "text/javascript; charset=utf-8"],
  ["/turnstile-widget.js", "text/javascript; charset=utf-8"],
  ["/five-star-private-quotes.js", "text/javascript; charset=utf-8"],
  ["/owner-dashboard.js", "text/javascript; charset=utf-8"],
  ["/five-star-logo.png", "image/png"],
  ["/assets/bbb-load-logo.jpg", "image/jpeg"],
  ["/ground-breakers-logo.png", "image/png"],
  ["/ground-breakers-scene.png", "image/png"],
  ["/bbb-logistics-header.png", "image/png"],
  ["/bbb-page-background.jpg", "image/jpeg"]
]);
const previewScripts = new Map([
  ["/__owner-preview.js", "owner-preview.js"],
  ["/__ground-preview.js", "ground-breakers-preview.js"]
]);
const csp = "default-src 'self'; connect-src 'none'; img-src 'self' data:; style-src 'self' 'unsafe-inline'; form-action 'none'; frame-src 'none'";

http.createServer(async (req, res) => {
  const pathname = new URL(req.url, "http://127.0.0.1").pathname;
  const asset = pathname === "/" ? "/index.html" : pathname;
  if (req.method !== "GET" || (!assets.has(asset) && !previewScripts.has(asset))) {
    res.writeHead(404, { "Content-Type": "text/plain", "Cache-Control": "no-store", "Content-Security-Policy": csp });
    return res.end("Not found");
  }
  try {
    let content = await fs.readFile(previewScripts.has(asset)
      ? path.join(__dirname, previewScripts.get(asset))
      : path.join(root, asset.slice(1)));
    if (asset === "/index.html") {
      content = Buffer.from(content.toString("utf8").replace("</body>", '  <script src="/__owner-preview.js"></script>\n  <script src="/__ground-preview.js"></script>\n</body>'));
    }
    res.writeHead(200, {
      "Content-Type": previewScripts.has(asset) ? "text/javascript; charset=utf-8" : assets.get(asset),
      "Cache-Control": "no-store",
      "Content-Security-Policy": csp
    });
    res.end(content);
  } catch (error) {
    console.error("Could not serve local preview asset:", asset, error.message);
    res.writeHead(500, { "Content-Type": "text/plain", "Cache-Control": "no-store", "Content-Security-Policy": csp });
    res.end("Could not load preview asset");
  }
}).listen(18742, "127.0.0.1", () => console.log("Isolated BBB preview ready at http://127.0.0.1:18742/"));
