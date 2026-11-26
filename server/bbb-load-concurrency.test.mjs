import { test } from "node:test";
import assert from "node:assert/strict";
import { execFile, spawn } from "node:child_process";
import { promisify } from "node:util";
import { readFile } from "node:fs/promises";

const execFileAsync = promisify(execFile);
const container = process.env.BBB_LOAD_TEST_CONTAINER;

function sql(text) {
  return new Promise((resolve, reject) => {
    const process = spawn("docker", ["exec", "-i", container, "psql", "-X", "-qAt",
      "-v", "ON_ERROR_STOP=1", "-U", "postgres"]);
    let stdout = "";
    let stderr = "";
    process.stdout.on("data", data => { stdout += data; });
    process.stderr.on("data", data => { stderr += data; });
    process.on("error", reject);
    process.on("close", code => {
      if (code === 0) resolve(stdout.trim());
      else reject(new Error(stderr));
    });
    process.stdin.end(text);
  });
}

async function waitForLock() {
  for (let i = 0; i < 50; i++) {
    if (await sql("select exists(select 1 from pg_locks where locktype = 'advisory' and granted);") === "t") return;
    await new Promise(resolve => setTimeout(resolve, 50));
  }
  throw new Error("Archive transaction did not acquire its advisory lock");
}

test("archive serializes concurrent provisioning and load submission",
  { skip: !container && "Set BBB_LOAD_TEST_CONTAINER to a labeled, network-isolated disposable PostgreSQL container" },
  async () => {
    assert.match(container, /^bbb-load-log-local-test-[a-z0-9-]+$/, "Refusing an unexpected container name");
    const { stdout } = await execFileAsync("docker", ["inspect", "--format",
      '{{.HostConfig.NetworkMode}} {{index .Config.Labels "bbb-load-isolated-test"}}', container]);
    assert.equal(stdout.trim(), "none true", "Refusing to use a non-isolated or unlabeled database");
    await sql(`
      create role anon; create role authenticated; create role service_role bypassrls;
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
      create policy owner_self on public.bbb_owners for select to authenticated using (user_id = auth.uid());
    `);
    for (const file of ["bbb_load_companies.sql", "tests/bbb_load_companies.sql", "bbb_load_workflow.sql",
      "tests/bbb_load_workflow.sql", "bbb_load_account_provisioning.sql", "bbb_load_history_archive.sql",
      "bbb_load_item_archive.sql", "tests/bbb_load_item_archive.sql"]) {
      await sql(await readFile(new URL(`../supabase/${file}`, import.meta.url), "utf8"));
    }

    const owner = "11111111-1111-4111-8111-111111111111";
    const admin = "22222222-2222-4222-8222-222222222222";
    const driver = "33333333-3333-4333-8333-333333333333";
    const candidate = "44444444-4444-4444-8444-444444444444";
    const company = "55555555-5555-4555-8555-555555555555";
    const crew = "66666666-6666-4666-8666-666666666666";
    const crew2 = "77777777-7777-4777-8777-777777777777";
    await sql(`
      insert into auth.users(id) values ('${owner}'), ('${admin}'), ('${driver}'), ('${candidate}');
      insert into public.bbb_owners values ('${owner}');
      insert into public.bbb_load_companies(id,name) values ('${company}','Company');
      select set_config('request.jwt.claim.sub','${owner}',false);
      insert into public.bbb_load_crew(id,company_id,first_name,last_name)
        values ('${crew}','${company}','Driver','One'), ('${crew2}','${company}','Driver','Two');
      set role service_role;
      select public.bbb_load_provision_member('${owner}','${admin}','${company}','admin',null);
      select public.bbb_load_provision_member('${admin}','${driver}','${company}','driver','${crew}');
    `);

    const archiveAdmin = sql(`
      begin; select set_config('request.jwt.claim.sub','${owner}',true); set local role authenticated;
      select public.bbb_load_set_item_archived('user','${admin}',true); select pg_sleep(2); commit;
    `);
    await waitForLock();
    const provision = sql(`
      set role service_role;
      select public.bbb_load_provision_member('${admin}','${candidate}','${company}','driver','${crew2}');
    `);
    await assert.rejects(provision, /Cannot create this account/);
    await archiveAdmin;
    assert.equal(await sql(`select count(*) from public.bbb_load_members where user_id = '${candidate}';`), "0");

    const archiveDriver = sql(`
      begin; select set_config('request.jwt.claim.sub','${owner}',true); set local role authenticated;
      select public.bbb_load_set_item_archived('user','${driver}',true); select pg_sleep(2); commit;
    `);
    await waitForLock();
    const submit = sql(`
      select set_config('request.jwt.claim.sub','${driver}',false); set role authenticated;
      select public.bbb_load_submit(gen_random_uuid(),'${company}','${crew}','2026-01-01',
        'PID','Pickup','Drop-off','08:00','09:00','Gravel');
    `);
    await assert.rejects(submit, /Active Load Log access is required/);
    await archiveDriver;
    assert.equal(await sql("select count(*) from public.bbb_load_records;"), "0");
  });
