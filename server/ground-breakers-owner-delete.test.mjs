import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { handleGroundRoute } from "./ground-breakers-routes.mjs";
import { groundOwnerDeleteDependencies, handleGroundOwnerDelete } from "./ground-breakers-owner-delete.mjs";

const identity = { verified: true, company: "ground-breakers", role: "owner", id: "10000000-0000-4000-8000-000000000001" };

test("permanent Ground Breakers deletion is disabled", async () => {
  const deps = groundOwnerDeleteDependencies({ enabled: true, ownerId: identity.id });
  assert.equal(deps.enabled, false);
  const response = await handleGroundOwnerDelete();
  assert.equal(response.status, 410);
  assert.match((await response.json()).error, /role-scoped archiving/);
});

test("the Ground Breakers HTTP host no longer exposes permanent-delete routes or SQL", async () => {
  const deps = {
    enabled: true,
    verifyIdentity: async () => identity,
    inbox: { list: async () => ({}), setRead: async () => true, photo: async () => null }
  };
  for (const path of ["/owner/records?kind=load", "/owner/records/delete"]) {
    const request = new Request(`https://example.invalid${path}`, { headers: { authorization: "Bearer test-token" } });
    assert.equal((await handleGroundRoute(request, deps)).status, 404);
  }
  const sql = await readFile(new URL("../supabase/ground_breakers_owner_delete_preparation.sql", import.meta.url), "utf8");
  assert.match(sql, /DEPRECATED/);
  assert.doesNotMatch(sql, /create function public\.ground_breakers_owner_delete/i);
});
