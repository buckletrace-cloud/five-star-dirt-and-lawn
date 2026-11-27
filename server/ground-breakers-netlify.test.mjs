import { test } from "node:test";
import assert from "node:assert/strict";
import { handleGroundNetlifyEvent } from "./ground-breakers-netlify.mjs";
import { groundBreakersBrowserConfig } from "./ground-breakers-netlify-config.mjs";

test("Netlify requests require an explicitly configured gateway", async () => {
  const event = { httpMethod: "GET", path: "/api/ground-breakers/staff/me" };
  assert.equal((await handleGroundNetlifyEvent(event)).statusCode, 503);
  assert.equal((await handleGroundNetlifyEvent(event, {
    gateway: { authorizeIncoming: async () => false }
  })).statusCode, 403);
  assert.equal((await handleGroundNetlifyEvent(event, {
    gateway: { authorizeIncoming: async () => { throw new Error("unavailable"); } }
  })).statusCode, 503);
});

test("Netlify adapter preserves repeated query values and keeps staff disabled without configuration", async () => {
  let url;
  const event = {
    httpMethod: "GET",
    path: "/.netlify/functions/ground-breakers/staff/archive",
    queryStringParameters: { kind: "material", archived: "true" },
    multiValueQueryStringParameters: { kind: ["material", "crew"] }
  };
  const result = await handleGroundNetlifyEvent(event, {
    env: {},
    gateway: { authorizeIncoming: async request => { url = new URL(request.url); return true; } }
  });
  assert.equal(url.pathname, "/staff/archive");
  assert.deepEqual(url.searchParams.getAll("kind"), ["material", "crew"]);
  assert.equal(url.searchParams.get("archived"), "true");
  assert.equal(result.statusCode, 503);
});

test("Netlify browser config cannot be enabled by environment variables", () => {
  const script = groundBreakersBrowserConfig({
    GB_STAFF_ENABLED: "true",
    GB_LOGIN_ENABLED: "true",
    GB_OWNER_ACCESS_ENABLED: "true"
  });
  assert.match(script, /"ownerAccess":false/);
  assert.match(script, /"login":false/);
  assert.match(script, /"staff":false/);
});
