import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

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
  for (const file of ["bbb_load_companies.sql", "bbb_load_workflow.sql", "bbb_load_pid_forms.sql", "bbb_load_subscriptions.sql"]) {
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

test("subscriptions: sign-up, user limits, unpaid lock, legacy companies", async () => {
  const db = await setup();
  try {
    await db.exec(await sqlFile("bbb_load_subscriptions.sql")); // re-runnable
    const signer = u(1), owner = u(2), stranger = u(3), legacyAdmin = u(4);
    await db.exec(`insert into auth.users (id, email) values ('${signer}', 'pat@example.com'), ('${owner}', 'owner@example.com'),
      ('${stranger}', 'x@example.com'), ('${legacyAdmin}', 'legacy@example.com');
      insert into public.bbb_owners values ('${owner}');`);

    // Only the server function's role can create a subscriber.
    await assert.rejects(() => as(db, "authenticated", signer, () =>
      db.query("select public.bbb_load_create_subscriber($1, 'Pat Hauling', 'Pat', 'Smith', '', 't15')", [signer])), /permission denied/);
    const create = (user, tier = "t15") => as(db, "service_role", null, () =>
      db.query("select public.bbb_load_create_subscriber($1, 'Pat Hauling', 'Pat', 'Smith', '555-0100', $2) as id", [user, tier]))
      .then(r => r.rows[0].id);
    const company = await create(signer);
    assert.equal(await create(signer), company, "repeat sign-up returns same company");
    await assert.rejects(() => create(owner), /owner logins cannot/);
    await assert.rejects(() => create(stranger, "t99"), /Enter your name/);

    const made = (await db.query(`select c.name, c.email, m.role, cr.first_name, cr.role as crew_role, s.tier
      from public.bbb_load_members m join public.bbb_load_companies c on c.id = m.company_id
      join public.bbb_load_crew cr on cr.id = m.crew_id join public.bbb_load_subscriptions s on s.company_id = c.id
      where m.user_id = $1`, [signer])).rows[0];
    assert.deepEqual(made, { name: "Pat Hauling", email: "pat@example.com", role: "admin", first_name: "Pat", crew_role: "admin", tier: "t15" });

    // The admin sees their plan; a stranger sees nothing and can't read subscription rows.
    const plan = await as(db, "authenticated", signer, () => db.query("select * from public.bbb_load_company_plan($1)", [company]));
    assert.equal(plan.rows[0].user_limit, 15);
    assert.equal(Number(plan.rows[0].users), 1);
    assert.equal(plan.rows[0].can_log, false, "unpaid until Square confirms");
    assert.equal((await as(db, "authenticated", stranger, () => db.query("select * from public.bbb_load_company_plan($1)", [company]))).rows.length, 0);
    assert.equal((await as(db, "authenticated", stranger, () => db.query("select * from public.bbb_load_subscriptions"))).rows.length, 0);

    // Unpaid: loads are blocked, even through the older submit function.
    await as(db, "authenticated", signer, () => db.query(`insert into public.bbb_load_pids (company_id, pid) values ($1, 'J1')`, [company]));
    const crew = (await db.query("select crew_id from public.bbb_load_members where user_id = $1", [signer])).rows[0].crew_id;
    const submit = () => as(db, "authenticated", signer, () => db.query(
      "select public.bbb_load_submit_job(gen_random_uuid(), $1, $2, '2026-12-01', 'haul', 'J1', 'Dirt', null, '08:00', '09:00') as n", [company, crew]));
    await assert.rejects(submit, /subscription is not active/);
    await assert.rejects(() => as(db, "authenticated", signer, () => db.query(
      "select public.bbb_load_submit(gen_random_uuid(), $1, $2, '2026-12-01', 'J1', '08:00', '09:00', 'Dirt')", [company, crew])), /subscription is not active/);

    // Paid and active: loads go through. Payment failure locks again.
    await db.query("update public.bbb_load_subscriptions set square_status = 'ACTIVE', payment_ok = true where company_id = $1", [company]);
    assert.equal((await submit()).rows[0].n, 1);
    await db.query("update public.bbb_load_subscriptions set payment_ok = false where company_id = $1", [company]);
    await assert.rejects(submit, /subscription is not active/);
    await db.query("update public.bbb_load_subscriptions set payment_ok = true, square_status = 'CANCELED' where company_id = $1", [company]);
    await assert.rejects(submit, /subscription is not active/);

    // User limit: 15 logins on t15 (the admin is one of them).
    for (let i = 0; i < 14; i++) {
      const id = u(100 + i);
      await db.exec(`insert into auth.users (id) values ('${id}');
        insert into public.bbb_load_crew (id, company_id, first_name, last_name) values ('${u(200 + i)}', '${company}', 'D', '${i}');
        insert into public.bbb_load_members (user_id, company_id, role, crew_id) values ('${id}', '${company}', 'driver', '${u(200 + i)}');`);
    }
    await db.exec(`insert into auth.users (id) values ('${u(300)}');
      insert into public.bbb_load_crew (id, company_id, first_name, last_name) values ('${u(301)}', '${company}', 'One', 'Too many');`);
    await assert.rejects(() => db.exec(`insert into public.bbb_load_members (user_id, company_id, role, crew_id)
      values ('${u(300)}', '${company}', 'driver', '${u(301)}')`), /allows 15 users/);
    await db.query("update public.bbb_load_subscriptions set tier = 't30' where company_id = $1", [company]);
    await db.exec(`insert into public.bbb_load_members (user_id, company_id, role, crew_id) values ('${u(300)}', '${company}', 'driver', '${u(301)}')`);

    // Hand-made companies: no subscription, unlimited, always allowed to log.
    const legacy = u(900);
    await db.exec(`insert into public.bbb_load_companies (id, name) values ('${legacy}', 'Legacy Co');
      insert into public.bbb_load_members (user_id, company_id, role) values ('${legacyAdmin}', '${legacy}', 'admin');`);
    const legacyPlan = await as(db, "authenticated", legacyAdmin, () => db.query("select * from public.bbb_load_company_plan($1)", [legacy]));
    assert.equal(legacyPlan.rows[0].user_limit, null);
    assert.equal(legacyPlan.rows[0].can_log, true);
    // A login already in another company can't sign up again.
    await assert.rejects(() => create(legacyAdmin), /already belongs/);
  } finally {
    await db.close();
  }
});
