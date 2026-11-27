import { test } from "node:test";
import assert from "node:assert/strict";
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

test("isolated test owner setup refuses nonempty projects", async () => {
  for (const existing of [
    "",
    "insert into auth.users (id) values ('00000000-0000-4000-8000-000000000001')",
    "insert into storage.objects (id) values (1)",
    "create view public.existing_view as select 1",
    "create function public.bbb_existing() returns integer language sql as 'select 1'",
  ]) {
    const db = new PGlite();
    try {
      await db.exec(`
        create role anon;
        create role authenticated;
        create role service_role;
        create schema auth;
        create schema storage;
        create table auth.users (id uuid primary key);
        create table storage.objects (id integer primary key);
        create function auth.uid() returns uuid language sql as 'select null::uuid';
        ${existing};
      `);
      if (existing) {
        await assert.rejects(run(db, "tests/bbb_load_test_owner_setup.sql"), /Test project is not empty/);
        await db.exec("rollback");
        const result = await db.query("select to_regclass('public.bbb_owners') as owners");
        assert.equal(result.rows[0].owners, null);
      } else {
        await run(db, "tests/bbb_load_test_owner_setup.sql");
        const result = await db.query("select to_regclass('public.bbb_owners') as owners");
        assert.equal(result.rows[0].owners, "bbb_owners");
      }
    } finally {
      await db.close();
    }
  }
});

test("isolated test migrations match their sources and refuse populated projects", async () => {
  const migrations = await readFile(new URL("../supabase/tests/bbb_load_test_migrations.sql", import.meta.url), "utf8");
  const checks = await readFile(new URL("../supabase/tests/bbb_load_test_project_checks.sql", import.meta.url), "utf8");
  const fixture = await readFile(new URL("../supabase/tests/bbb_load_item_archive.sql", import.meta.url), "utf8");
  assert.ok(checks.includes(`-- Source: supabase/tests/bbb_load_item_archive.sql\n${
    fixture.replace(/^begin;\n|^rollback;\n/gm, "")}`));
  for (const name of ["bbb_load_companies.sql", "bbb_load_workflow.sql",
    "bbb_load_account_provisioning.sql", "bbb_load_history_archive.sql", "bbb_load_item_archive.sql"]) {
    const source = await readFile(new URL(`../supabase/${name}`, import.meta.url), "utf8");
    const body = source.replace(/^begin;\n|^commit;\n/gm, "");
    assert.ok(migrations.includes(`-- Source: supabase/${name}\n${body}`), `${name} differs from test setup`);
  }
  for (const populated of [false, true]) {
    const db = await setup();
    try {
      await db.exec("create schema storage; create table storage.objects (id integer primary key)");
      if (populated) {
        await db.exec("insert into auth.users (id) values ('00000000-0000-4000-8000-000000000001')");
        await assert.rejects(db.exec(migrations), /Unexpected test project state/);
        await db.exec("rollback");
        const result = await db.query("select to_regclass('public.bbb_load_companies') as companies");
        assert.equal(result.rows[0].companies, null);
      } else {
        await db.exec(migrations);
        await db.exec(checks);
        const result = await db.query("select count(*)::integer as users from auth.users");
        assert.equal(result.rows[0].users, 0);
        await db.exec("insert into auth.users (id) values ('00000000-0000-4000-8000-000000000001')");
        await assert.rejects(db.exec(checks), /Test project contains data/);
        await db.exec("rollback");
      }
    } finally {
      await db.close();
    }
  }
});

test("isolated owner assignment requires the confirmed fictional account", async () => {
  for (const [email, confirmed] of [
    ["load-log-test-owner@example.com", true],
    ["load-log-test-owner@example.com", false],
    ["other@example.com", true],
  ]) {
    const db = await setup();
    try {
      await db.exec(`
        alter table auth.users add column email_confirmed_at timestamptz;
        create schema storage;
        create table storage.objects (id integer primary key);
      `);
      await run(db, "tests/bbb_load_test_migrations.sql");
      await db.exec(`
        insert into auth.users (id, email, email_confirmed_at)
        values ('00000000-0000-4000-8000-000000000001', '${email}', ${confirmed ? "now()" : "null"});
      `);
      if (email !== "load-log-test-owner@example.com" || !confirmed) {
        await assert.rejects(run(db, "tests/bbb_load_test_owner_assignment.sql"), /test owner was not found/);
        await db.exec("rollback");
        const result = await db.query("select count(*)::integer as owners from public.bbb_owners");
        assert.equal(result.rows[0].owners, 0);
      } else {
        await run(db, "tests/bbb_load_test_owner_assignment.sql");
        const result = await db.query(`
          select count(*)::integer as owners from public.bbb_owners o
          join public.bbb_load_archive_owner a on a.user_id = o.user_id
        `);
        assert.equal(result.rows[0].owners, 1);
        await run(db, "tests/bbb_load_test_marker.sql");
        await db.exec("set role anon");
        const marker = await db.query("select public.bbb_load_test_marker() as marker");
        assert.equal(marker.rows[0].marker, "bbb-load-disposable-v1");
        await db.exec("reset role");
        await assert.rejects(run(db, "tests/bbb_load_test_marker.sql"), /Unexpected test project state/);
        await db.exec("rollback");
      }
    } finally {
      await db.close();
    }
  }
});
