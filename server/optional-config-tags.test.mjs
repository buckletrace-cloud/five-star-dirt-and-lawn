import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildProductionSite } from "./build-production-site.mjs";
import { config } from "./netlify-edge/share-preview.mjs";

test("live build drops script tags for optional config files that are not present", async () => {
  const out = await mkdtemp(join(tmpdir(), "site-"));
  try {
    await buildProductionSite(out);
    const html = await readFile(join(out, "index.html"), "utf8");
    assert.doesNotMatch(html, /bbb-contact-config\.js|bbb-customers-config\.js/);
    assert.match(html, /<script src="bbb-contact\.js[^"]*"><\/script>/);
    assert.match(html, /<script src="bbb-owner-customers\.js"><\/script>/);
  } finally { await rm(out, { recursive: true, force: true }); }
});

test("share-preview runs only for preview bots and crawlers, never ordinary browsers", () => {
  const rule = new RegExp(config.header["netlify-agent-category"]);
  for (const bot of ["page-preview", "crawler"]) assert.match(bot, rule);
  assert.doesNotMatch("browser", rule);
});
