import { test } from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

async function setup() {
  const db = new PGlite();
  await db.exec(`
    create role anon;
    create role authenticated;
    create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as $$
      select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid
    $$;
    grant usage on schema auth to authenticated, service_role;
    grant execute on function auth.uid() to authenticated, service_role;
    create table public.bbb_owners (user_id uuid primary key references auth.users(id));
    alter table public.bbb_owners enable row level security;
    grant select on public.bbb_owners to authenticated, service_role;
    create policy owner_self on public.bbb_owners for select to authenticated
      using (user_id = auth.uid());
  `);
  return db;
}

async function run(db, file) {
  await db.exec(await readFile(new URL(`../supabase/${file}`, import.meta.url), "utf8"));
}

test("Load Log baseline preserves company isolation and load numbering", async () => {
  const db = await setup();
  try {
    await run(db, "bbb_load_companies.sql");
    await run(db, "tests/bbb_load_companies.sql");
    await run(db, "bbb_load_workflow.sql");
    await run(db, "tests/bbb_load_workflow.sql");
  } finally {
    await db.close();
  }
});

test("Load Log archives preserve history and enforce scoped access", async () => {
  const db = await setup();
  try {
    for (const file of ["bbb_load_companies.sql", "bbb_load_workflow.sql",
      "bbb_load_account_provisioning.sql", "bbb_load_history_archive.sql",
      "bbb_load_item_archive.sql", "tests/bbb_load_item_archive.sql"]) {
      await run(db, file);
    }
  } finally {
    await db.close();
  }
});

test("release preflight runs read-only with missing and installed Load Log objects", async () => {
  const db = await setup();
  try {
    await run(db, "bbb_load_release_preflight.sql");
    for (const file of ["bbb_load_companies.sql", "bbb_load_workflow.sql",
      "bbb_load_account_provisioning.sql", "bbb_load_history_archive.sql", "bbb_load_item_archive.sql"]) {
      await run(db, file);
    }
    await run(db, "bbb_load_release_preflight.sql");
  } finally {
    await db.close();
  }
});
