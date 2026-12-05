// Builds the live site (bbblogistics.org) into ./site: every website file from the repository root,
// plus the Ground Breakers browser settings served by the ground-breakers-config function.
// Optional local settings files that are not in Git (bbb-contact-config.js, bbb-customers-config.js) are
// copied when present, exactly as the hand-uploaded site used them.
import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const websiteTypes = new Set([".html", ".js", ".css", ".png", ".jpg", ".jpeg", ".webp", ".svg", ".ico", ".txt", ".webmanifest"]);
const notWebsite = new Set(["netlify.toml", "netlify-preview.toml"]);
const configScript = '<script src="/__ground-breakers-config.js"></script>';
const optionalConfigs = ["bbb-contact-config.js", "bbb-customers-config.js"];

export async function buildProductionSite(output = join(root, "site")) {
  await rm(output, { recursive: true, force: true });
  await mkdir(output, { recursive: true });
  const copied = [];
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name.startsWith(".") || notWebsite.has(entry.name) ||
        !websiteTypes.has(extname(entry.name).toLowerCase()) || entry.name === "index.html") continue;
    await copyFile(join(root, entry.name), join(output, entry.name)); copied.push(entry.name);
  }
  for (const entry of await readdir(join(root, "assets"), { withFileTypes: true })) {
    if (!entry.isFile() || !websiteTypes.has(extname(entry.name).toLowerCase())) continue;
    await mkdir(join(output, "assets"), { recursive: true });
    await copyFile(join(root, "assets", entry.name), join(output, "assets", entry.name)); copied.push(`assets/${entry.name}`);
  }
  let html = await readFile(join(root, "index.html"), "utf8");
  const anchor = '<script src="turnstile-widget.js"></script>';
  if (html.split(anchor).length !== 2) throw new Error("index.html script order changed; cannot place Ground Breakers settings.");
  if (!html.includes(configScript)) html = html.replace(anchor, `${configScript}\n  ${anchor}`);
  // The optional settings files stay out of Git. When one is absent, drop its script tag so visitors
  // don't request a missing file (a 404 on every page load); the feature it controls stays off either way.
  for (const optional of optionalConfigs) {
    if (!copied.includes(optional)) html = html.replace(new RegExp(`[ \\t]*<script src="${optional.replace(/\./g, "\\.")}"></script>\\r?\\n?`), "");
  }
  await writeFile(join(output, "index.html"), html);
  for (const required of ["app.js", "styles.css", "ground-breakers-live.js", "ground-breakers-logo.png"]) {
    if (!copied.includes(required)) throw new Error(`Missing website file: ${required}`);
  }
  return copied.length + 1;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  console.log(`Live site built into ./site (${await buildProductionSite()} files).`);
}
