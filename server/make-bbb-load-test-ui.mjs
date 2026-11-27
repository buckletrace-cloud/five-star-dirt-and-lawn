import { readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { gzipSync } from "node:zlib";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = path => readFile(resolve(root, path), "utf8");
const input = process.argv[2] || "";
const output = resolve(process.argv[3] || resolve(root, "supabase/tests/bbb_load_test_ui.generated.html"));
const url = new URL(input);
if (url.protocol !== "https:" || !/^[a-z0-9]+\.supabase\.co$/.test(url.hostname) ||
    url.username || url.password || url.port || url.pathname !== "/" || url.search || url.hash) {
  throw new Error("Provide the isolated test project's HTTPS Supabase URL.");
}
for (const name of ["five-star-config.js", "dirtworks-config.js"]) {
  const config = await read(name);
  if ([...config.matchAll(/https:\/\/[a-z0-9-]+\.supabase\.co/gi)].some(match => match[0].toLowerCase() === url.origin)) {
    throw new Error("The test project must not be a configured production project.");
  }
}

const html = await read("index.html");
const body = html.match(/<body>([\s\S]*?)<\/body>/)?.[1];
if (!body) throw new Error("Could not find the portal body.");
const scriptTags = [...body.matchAll(/<script src="([^"]+)"><\/script>/g)].map(match => match[1]);
const expected = [
  "https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2",
  "five-star-config.js", "dirtworks-config.js",
  "https://cdn.jsdelivr.net/npm/qrcode-generator@1.4.4/qrcode.js",
  "app.js", "owner-dashboard.js", "bbb-load-portal.js", "bbb-load-records.js",
  "bbb-contact-config.js", "bbb-contact.js", "bbb-customers-config.js", "bbb-owner-customers.js",
  "ground-breakers.js", "turnstile-widget.js", "ground-breakers-live.js",
  "ground-breakers-owner-accounts.js", "ground-breakers-owner-delete.js", "five-star-private-quotes.js",
];
if (JSON.stringify(scriptTags.map(src => src.split("?")[0])) !== JSON.stringify(expected)) {
  throw new Error("Portal scripts changed; inspect the preview before generating it.");
}
const skipped = new Set([
  ...expected.slice(0, 4), "bbb-contact-config.js", "bbb-customers-config.js",
]);
const scripts = await Promise.all(scriptTags
  .map(src => src.split("?")[0])
  .filter(src => !skipped.has(src))
  .map(read));
const sdk = await read("server/node_modules/@supabase/supabase-js/dist/umd/supabase.js");
const licenses = await Promise.all([
  ...["supabase-js", "auth-js", "functions-js", "postgrest-js", "realtime-js", "storage-js"]
    .map(name => read(`server/node_modules/@supabase/${name}/LICENSE`)),
  read("server/node_modules/@supabase/phoenix/LICENSE.md"),
  read("server/node_modules/iceberg-js/LICENSE"),
]);
const payload = JSON.stringify({
  body: body.replace(/<script src="[^"]+"><\/script>/g, ""),
  css: await read("styles.css"),
  sdk,
  scripts,
}).replace(/</g, "\\u003c");
const shell = await read("supabase/tests/bbb_load_test_ui_shell.html");
const licenseComment = `<!-- Bundled browser client notices:\n${licenses.join("\n\n").replace(/--/g, "- -")}\n-->\n`;
const page = licenseComment + shell
  .replaceAll("__TEST_PROJECT_URL__", url.origin)
  .replace("__PAYLOAD__", payload);
const compressed = gzipSync(page, { level: 9 }).toString("base64");
const portable = `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>Load Log test portal</title></head>
<body><p id="status">Opening the test portal...</p>
<script type="application/octet-stream" id="payload">${compressed}</script>
<script>
  (async () => {
    try {
      const binary = atob(document.getElementById("payload").textContent);
      const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
      const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
      const page = await new Response(stream).text();
      document.open();
      document.write(page);
      document.close();
    } catch {
      document.getElementById("status").textContent = "Could not open the test portal. Check that all pieces were copied in order, or use a current version of Chrome or Edge.";
    }
  })();
</script></body></html>`;
await writeFile(output, portable, { flag: "wx" });
console.log(`Created isolated UI test page: ${output}`);
