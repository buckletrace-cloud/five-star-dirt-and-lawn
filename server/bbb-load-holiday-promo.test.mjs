import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { applySharePreview } from "./netlify-edge/share-preview.mjs";
import { LOAD_LOG_DOMAIN, isLoadLogHost } from "./load-log-domain.mjs";

const sqlFile = name => readFile(new URL(`../supabase/${name}`, import.meta.url), "utf8");
const u = n => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

async function setup() {
  const db = new PGlite();
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    create schema auth;
    grant usage on schema auth to authenticated, service_role;
    create table auth.users (id uuid primary key, email text);
    grant select on auth.users to service_role;
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant execute on function auth.uid() to authenticated;
    grant usage on schema public to authenticated, service_role;
    create table public.bbb_owners (user_id uuid primary key references auth.users(id));
    alter table public.bbb_owners enable row level security;
    grant select on public.bbb_owners to authenticated;
    create policy own on public.bbb_owners for select to authenticated using (user_id = auth.uid());
  `);
  for (const file of ["bbb_load_companies.sql", "bbb_load_workflow.sql", "bbb_load_pid_forms.sql", "bbb_load_subscriptions.sql",
    "bbb_load_holiday_promo.sql", "bbb_load_holiday_promo.sql"]) {
    await db.exec(await sqlFile(file));
  }
  return db;
}

async function as(db, role, user, fn) {
  await db.exec("begin");
  try {
    if (user) await db.query("select set_config('request.jwt.claim.sub', $1, true)", [user]);
    await db.exec(`set local role ${role}`);
    const result = await fn();
    await db.exec("commit");
    return result;
  } catch (error) {
    await db.exec("rollback");
    throw error;
  }
}

// Pretend today is a given date (Central time).
const setToday = (db, day) => db.exec(`create or replace function public.bbb_load_today() returns date
  language sql stable set search_path = '' as $$ select date '${day}' $$;`);

test("holiday promo: free month for sign-ups through Jan 31, 2027, then paid like everyone else", async () => {
  const db = await setup();
  try {
    const early = u(1), late = u(2);
    await db.exec(`insert into auth.users (id, email) values ('${early}', 'a@example.com'), ('${late}', 'b@example.com');`);
    const create = user => as(db, "service_role", null, () =>
      db.query("select public.bbb_load_create_subscriber($1, 'Co', 'Pat', 'Smith', '', 't15') as id", [user])).then(r => r.rows[0].id);
    const plan = (user, company) => as(db, "authenticated", user, () =>
      db.query("select * from public.bbb_load_company_plan($1)", [company])).then(r => r.rows[0]);

    // Signed up on the last promo day: 30 free days, no card, can log.
    await setToday(db, "2027-01-31");
    assert.equal((await db.query("select public.bbb_load_promo_free_until()::text as d")).rows[0].d, "2027-03-02");
    const company = await create(early);
    let p = await plan(early, company);
    assert.equal(p.square_status, "NONE");
    assert.equal(p.can_log, true, "free month works with no card");
    assert.equal(p.free_until.toISOString().slice(0, 10), "2027-03-02");

    const crew = (await db.query("select crew_id from public.bbb_load_members where user_id = $1", [early])).rows[0].crew_id;
    await as(db, "authenticated", early, () => db.query(`insert into public.bbb_load_pids (company_id, pid) values ($1, 'J1')`, [company]));
    const submit = () => as(db, "authenticated", early, () => db.query(
      "select public.bbb_load_submit_job(gen_random_uuid(), $1, $2, '2027-01-10', 'haul', 'J1', 'Dirt', null, '08:00', '09:00') as n", [company, crew]));
    assert.equal((await submit()).rows[0].n, 1);

    // Last free day still works; the day after, it's locked until paid.
    await setToday(db, "2027-03-02");
    assert.equal((await plan(early, company)).can_log, true);
    await setToday(db, "2027-03-03");
    p = await plan(early, company);
    assert.equal(p.can_log, false);
    assert.equal(p.free_until, null, "an expired free month isn't shown");
    await assert.rejects(submit, /subscription is not active/);
    await db.query("update public.bbb_load_subscriptions set square_status = 'ACTIVE', payment_ok = true where company_id = $1", [company]);
    assert.equal((await plan(early, company)).can_log, true);

    // After the promo ends, new sign-ups get no free month.
    await setToday(db, "2027-02-01");
    assert.equal((await db.query("select public.bbb_load_promo_free_until() as d")).rows[0].d, null);
    const lateCompany = await create(late);
    p = await plan(late, lateCompany);
    assert.equal(p.free_until, null);
    assert.equal(p.can_log, false);

    // Hand-made companies are unaffected.
    const legacy = u(900), legacyAdmin = u(901);
    await db.exec(`insert into auth.users (id) values ('${legacyAdmin}');
      insert into public.bbb_load_companies (id, name) values ('${legacy}', 'Legacy Co');
      insert into public.bbb_load_members (user_id, company_id, role) values ('${legacyAdmin}', '${legacy}', 'admin');`);
    assert.equal((await plan(legacyAdmin, legacy)).can_log, true);
  } finally {
    await db.close();
  }
});

test("Load Log domain: app.js and the server agree; previews brand the Load Log domain", async () => {
  const app = await readFile(new URL("../app.js", import.meta.url), "utf8");
  const match = app.match(/const LOAD_LOG_DOMAIN = "([^"]*)";/);
  assert.ok(match, "app.js sets LOAD_LOG_DOMAIN");
  assert.equal(match[1], LOAD_LOG_DOMAIN, "app.js and server/load-log-domain.mjs must match");

  assert.equal(isLoadLogHost("www.loadlog.example", "loadlog.example"), true);
  assert.equal(isLoadLogHost("bbblogistics.org", "loadlog.example"), false);
  assert.equal(isLoadLogHost("anything.com", ""), false, "off until a domain is set");

  const html = '<title>BBB Logistics</title>\n<!-- share-preview:start x -->old<!-- share-preview:end -->';
  const home = applySharePreview(html, "", "https://loadlog.example", true);
  assert.match(home, /<title>BBB Load Log<\/title>/);
  assert.match(home, /og:url" content="https:\/\/loadlog\.example\/"/);
  assert.match(home, /og:site_name" content="BBB Load Log"/);
  const bbb = applySharePreview(html, "load-log");
  assert.match(bbb, /bbblogistics\.org\/\?page=load-log/);
  assert.match(bbb, /<title>BBB Logistics<\/title>/);
});
