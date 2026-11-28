import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { buildIsolatedPreview } from "./build-isolated-preview.mjs";
import { BBB_TEST_URL, GROUND_BREAKERS_TEST_URL, isIsolatedPreviewEnvironment } from "./isolated-preview-projects.mjs";
import { handler as apiHandler } from "./netlify-functions/ground-breakers.mjs";
import { handler as configHandler } from "./netlify-functions/ground-breakers-config.mjs";

test("preview build serves only test configuration and explicitly selected assets", async () => {
  const output = await mkdtemp(join(tmpdir(), "gb-preview-"));
  try {
    await assert.rejects(() => buildIsolatedPreview(output, {
      BBB_TEST_SIGN_IN_ENABLED: "true", BBB_TEST_PUBLIC_KEY: "sb_secret_not-public"
    }));
    await buildIsolatedPreview(output, { BBB_TEST_SIGN_IN_ENABLED: "true", BBB_TEST_PUBLIC_KEY: "sb_publishable_fictional" });
    const html = await readFile(join(output, "index.html"), "utf8");
    const config = await readFile(join(output, "bbb-test-config.js"), "utf8");
    const app = await readFile(join(output, "app.js"), "utf8");
    assert.match(html, /TEST PREVIEW/);
    assert.match(html, /\/__ground-breakers-config\.js/);
    assert.doesNotMatch(html, /five-star-config\.js|dirtworks-config\.js|bbb-contact-config\.js|bbb-customers-config\.js/);
    for (const [, src] of html.matchAll(/<script src="([^"]+)"/g)) {
      if (src.startsWith("https://") || src === "/__ground-breakers-config.js") continue;
      await readFile(join(output, src.replace(/^\//, "").split("?")[0]));
    }
    assert.match(config, new RegExp(BBB_TEST_URL.replaceAll(".", "\\.")));
    assert.doesNotMatch(config, /gffdczcokrhhkrpubacx|gnfpdjrdrktnqeuoided/);
    assert.doesNotMatch(app, /https:\/\/bbblogistics\.org\/\?page=five-star/);
    const files = await readdir(output);
    for (const forbidden of ["five-star-config.js", "dirtworks-config.js", "supabase", "server", ".env"]) {
      assert.equal(files.includes(forbidden), false);
    }
    await assert.rejects(() => buildIsolatedPreview(output, { BBB_TEST_PUBLIC_KEY: "sb_publishable_fictional" }));
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});

test("preview keeps BBB sign-in disabled without explicit approval", async () => {
  const output = await mkdtemp(join(tmpdir(), "gb-preview-disabled-"));
  try {
    await buildIsolatedPreview(output, { BBB_TEST_PUBLIC_KEY: "sb_publishable_fictional" });
    const config = await readFile(join(output, "bbb-test-config.js"), "utf8");
    assert.equal(config.trim(), "window.FIVE_STAR_SUPABASE_CONFIG = {};");
  } finally {
    await rm(output, { recursive: true, force: true });
  }
});

test("preview functions reject production or missing project configuration", async () => {
  assert.equal(isIsolatedPreviewEnvironment({}), false);
  assert.equal(isIsolatedPreviewEnvironment({
    BBB_OWNER_AUTH_URL: BBB_TEST_URL, GB_SUPABASE_URL: GROUND_BREAKERS_TEST_URL
  }), true);
  assert.equal(isIsolatedPreviewEnvironment({
    BBB_OWNER_AUTH_URL: "https://gffdczcokrhhkrpubacx.supabase.co", GB_SUPABASE_URL: GROUND_BREAKERS_TEST_URL
  }), false);
  const old = { ...process.env };
  try {
    process.env.BBB_OWNER_AUTH_URL = BBB_TEST_URL;
    process.env.GB_SUPABASE_URL = "https://production.supabase.co";
    process.env.GB_RELEASE_APPROVED = "true";
    const response = await apiHandler({ httpMethod: "GET", path: "/staff/me" });
    assert.equal(response.statusCode, 503);
    const config = await configHandler();
    assert.match(config.body, /"staff":false/);
    assert.doesNotMatch(config.body, /production\.supabase\.co/);
  } finally {
    for (const key of ["BBB_OWNER_AUTH_URL", "GB_SUPABASE_URL", "GB_RELEASE_APPROVED"]) {
      if (old[key] === undefined) delete process.env[key];
      else process.env[key] = old[key];
    }
  }
});
