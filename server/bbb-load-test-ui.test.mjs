import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile, mkdtemp, readdir, rm } from "node:fs/promises";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runInNewContext } from "node:vm";
import { gunzipSync } from "node:zlib";

const generator = new URL("./make-bbb-load-test-ui.mjs", import.meta.url);
const root = new URL("../", import.meta.url);

test("isolated UI bundle rejects production and contains the maintained portal sources", async () => {
  const dir = await mkdtemp(join(tmpdir(), "bbb-load-ui-test-"));
  const output = join(dir, "test.html");
  try {
    const config = await readFile(new URL("five-star-config.js", root), "utf8");
    const production = config.match(/https:\/\/[a-z0-9-]+\.supabase\.co/i)?.[0];
    assert.ok(production);
    const rejected = spawnSync(process.execPath, [generator.pathname, production, output], { encoding: "utf8" });
    assert.notEqual(rejected.status, 0);
    assert.match(rejected.stderr, /must not be a configured production project/);

    const generated = spawnSync(process.execPath, [generator.pathname, "https://previewtest.supabase.co", output], { encoding: "utf8" });
    assert.equal(generated.status, 0, generated.stderr);
    const portable = await readFile(output, "utf8");
    const compressed = portable.match(/<script type="application\/octet-stream" id="payload">([^<]+)<\/script>/)[1];
    const page = gunzipSync(Buffer.from(compressed, "base64")).toString("utf8");
    const partsDir = join(dir, "parts");
    const split = spawnSync(process.execPath, [
      new URL("./make-bbb-load-test-ui-parts.mjs", import.meta.url).pathname, output, partsDir,
    ], { encoding: "utf8" });
    assert.equal(split.status, 0, split.stderr);
    const files = (await readdir(partsDir)).sort();
    assert.ok(files.length > 1);
    const parts = await Promise.all(files.map(name => readFile(join(partsDir, name), "utf8")));
    assert.ok(parts.every(part => Buffer.byteLength(part) < 20000));
    const assembled = parts.join("\n");
    const assembledPayload = assembled.match(/<script type="application\/octet-stream" id="payload">([A-Za-z0-9+/=\s]+)<\/script>/)[1];
    assert.equal(gunzipSync(Buffer.from(assembledPayload, "base64")).toString("utf8"), page);
    assert.match(page, /connect-src https:\/\/previewtest\.supabase\.co/);
    assert.doesNotMatch(page, new RegExp(production.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
    assert.match(page, /bbb-load-disposable-v1/);
    const payload = JSON.parse(page.match(/<script type="application\/json" id="payload">([\s\S]*?)<\/script>/)[1]);
    assert.equal(payload.css, await readFile(new URL("styles.css", root), "utf8"));
    for (const file of ["app.js", "bbb-load-portal.js", "bbb-load-records.js"]) {
      assert.ok(payload.scripts.includes(await readFile(new URL(file, root), "utf8")), `${file} is missing`);
    }
    assert.ok(payload.sdk.length > 10000);
    assert.doesNotMatch(payload.body, /<script src=/);

    const overwrite = spawnSync(process.execPath, [generator.pathname, "https://previewtest.supabase.co", output], { encoding: "utf8" });
    assert.notEqual(overwrite.status, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test("test UI checks its marker before loading and blocks other project requests", async () => {
  const shell = await readFile(new URL("supabase/tests/bbb_load_test_ui_shell.html", root), "utf8");
  const script = shell.replaceAll("__TEST_PROJECT_URL__", "https://previewtest.supabase.co")
    .match(/<script>\s*([\s\S]*?)<\/script>/)[1];
  for (const marker of ["wrong-project", "bbb-load-disposable-v1"]) {
    const calls = [];
    const fetch = async input => {
      calls.push(typeof input === "string" ? input : input.url);
      return new Response(JSON.stringify(marker), { status: 200 });
    };
    const elements = {
      setup: { addEventListener(_type, callback) { this.callback = callback; } },
      key: { value: "sb_publishable_test" },
      status: { textContent: "" },
      open: { disabled: false },
      payload: { textContent: JSON.stringify({ body: "", css: "", sdk: "", scripts: [] }) },
    };
    const body = { innerHTML: "setup", prepend() {}, append() {} };
    const document = {
      body, head: { append() {} },
      getElementById(id) { return elements[id]; },
      createElement() { return { style: {}, textContent: "" }; },
      querySelectorAll() { return []; },
    };
    const window = { fetch };
    runInNewContext(script, { document, window, fetch, Request, URL, atob });
    await elements.setup.callback({ preventDefault() {} });
    assert.equal(elements.key.value, "");
    assert.equal(calls.length, 1);
    if (marker === "wrong-project") {
      assert.equal(body.innerHTML, "setup");
      assert.match(elements.status.textContent, /Could not verify/);
    } else {
      assert.equal(window.FIVE_STAR_SUPABASE_CONFIG.url, "https://previewtest.supabase.co");
      await assert.rejects(window.fetch("https://other.supabase.co/rest/v1/anything"), /Only the test project/);
      assert.equal(calls.length, 1);
    }
  }
});
