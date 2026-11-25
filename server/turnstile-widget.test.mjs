import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import vm from "node:vm";

test("Turnstile widget retries loading, consumes and resets tokens, and reports expiry", async () => {
  const source = await readFile(new URL("../turnstile-widget.js", import.meta.url), "utf8");
  let attempts = 0, options, resets = 0;
  const window = {};
  const document = {
    createElement: () => ({ remove() {} }),
    head: { append(script) {
      queueMicrotask(() => {
        if (++attempts === 1) return script.onerror();
        window.turnstile = {
          render(_element, config) { options = config; return "widget-id"; },
          reset(id) { assert.equal(id, "widget-id"); resets++; }
        };
        script.onload();
      });
    } }
  };
  vm.runInNewContext(source, { window, document, setTimeout, clearTimeout });
  const states = [];
  const widget = window.BBBTurnstile.create({
    element: {}, siteKey: "fictional", action: "bbb-contact",
    onChange: (value, state) => states.push([value, state])
  });
  await widget.prepare();
  assert.equal(states.at(-1)[1], "error");
  widget.reset();
  assert.equal(states.at(-1)[1], "error");
  await widget.prepare();
  assert.equal(attempts, 2);
  assert.equal(options.action, "bbb-contact");
  assert.equal(options.size, "compact");
  options.callback("fictional-token");
  assert.equal(widget.take(), "fictional-token");
  assert.equal(widget.take(), "");
  widget.reset();
  assert.equal(resets, 1);
  options.callback("new-token");
  options["expired-callback"]();
  assert.equal(widget.take(), "");
  assert.equal(states.at(-1)[1], "expired");
  options["error-callback"]();
  assert.equal(states.at(-1)[1], "error");
});
