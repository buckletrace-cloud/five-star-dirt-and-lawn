import { copyFile, mkdir, readFile, readdir, writeFile } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { isPublicKey } from "./ground-breakers-netlify-config.mjs";
import { BBB_TEST_URL } from "./isolated-preview-projects.mjs";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const assets = [
  "app.js", "styles.css", "owner-dashboard.js", "bbb-load-portal.js", "bbb-load-pids.js", "bbb-load-records.js", "bbb-load-signup.js", "bbb-load-drivers.js",
  "bbb-contact.js", "bbb-owner-customers.js", "ground-breakers.js", "ground-breakers-live.js",
  "ground-breakers-owner-accounts.js", "turnstile-widget.js", "five-star-private-quotes.js",
  "bbb-logistics-header.png", "bbb-page-background.jpg", "five-star-logo.png",
  "ground-breakers-logo.png", "ground-breakers-scene.png", "assets/bbb-load-logo.jpg", "assets/load-log-entry.jpg", "assets/load-log-history.jpg", "assets/load-log-pid.jpg"
];
const replacements = [
  ['<script src="five-star-config.js"></script>', '<script src="/bbb-test-config.js"></script>'],
  ['<script src="dirtworks-config.js"></script>', '<script src="/__ground-breakers-config.js"></script>'],
  ['<script src="bbb-contact-config.js"></script>', ""],
  ['<script src="bbb-customers-config.js"></script>', ""]
];

export async function buildIsolatedPreview(output, env = process.env) {
  const key = env.BBB_TEST_PUBLIC_KEY || "";
  const bbbEnabled = env.BBB_TEST_SIGN_IN_ENABLED === "true";
  if (bbbEnabled && !isPublicKey(key)) {
    throw new Error("BBB_TEST_PUBLIC_KEY must be a public Supabase key for the BBB test project.");
  }
  let html = await readFile(join(root, "index.html"), "utf8");
  for (const [original, replacement] of replacements) {
    if (html.split(original).length !== 2) throw new Error(`Preview entry is missing or duplicated: ${original}`);
    html = html.replace(original, replacement);
  }
  if (html.split("<body>").length !== 2) throw new Error("Preview body is missing or duplicated.");
  html = html.replace("<body>", '<body>\n  <div role="status" style="background:#fff3cd;color:#222;padding:12px;text-align:center">TEST PREVIEW: Use test accounts and fictional data only.</div>');
  await mkdir(output, { recursive: true });
  if ((await readdir(output)).length) throw new Error("Preview output directory must be empty.");
  for (const asset of assets) {
    const destination = join(output, asset);
    await mkdir(dirname(destination), { recursive: true });
    if (asset === "app.js") {
      const source = await readFile(join(root, asset), "utf8");
      const productionLink = 'const fiveStarPortalUrl = "https://bbblogistics.org/?page=five-star";';
      if (source.split(productionLink).length !== 2) throw new Error("Five Star portal link is missing or duplicated.");
      await writeFile(destination, source.replace(productionLink,
        'const fiveStarPortalUrl = new URL("/?page=five-star", window.location.origin).href;'));
    } else {
      await copyFile(join(root, asset), destination);
    }
  }
  await writeFile(join(output, "index.html"), html);
  const config = bbbEnabled ? { url: BBB_TEST_URL, anonKey: key } : {};
  await writeFile(join(output, "bbb-test-config.js"), `window.FIVE_STAR_SUPABASE_CONFIG = ${JSON.stringify(config)};\n`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await buildIsolatedPreview(join(root, "preview-site"));
}
