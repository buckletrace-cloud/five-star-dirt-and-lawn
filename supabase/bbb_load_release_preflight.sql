-- One read-only query. Run in the verified target project as an administrator.
-- It returns configuration metadata, not owner identifiers or account data.
with expected(name) as (values
  ('bbb_owners'), ('bbb_load_companies'), ('bbb_load_crew'), ('bbb_load_members'),
  ('bbb_load_records'), ('bbb_load_day_counters'), ('bbb_load_archive_owner'),
  ('bbb_load_history_archive_events'), ('bbb_load_item_archive_events')
),
tables as (
  select expected.name, c.oid is not null as present, c.relrowsecurity as rls_enabled,
    c.relforcerowsecurity as rls_forced
  from expected left join pg_catalog.pg_class c
    on c.oid = pg_catalog.to_regclass(pg_catalog.format('public.%I', expected.name))
),
policies as (
  select p.tablename, p.policyname, p.permissive, p.roles, p.cmd, p.qual, p.with_check
  from pg_catalog.pg_policies p
  where p.schemaname = 'public' and p.tablename in (select name from expected)
),
table_privileges as (
  select c.relname as table_name, r.rolname as role_name,
    pg_catalog.has_table_privilege(r.oid, c.oid, 'SELECT') as can_select,
    pg_catalog.has_table_privilege(r.oid, c.oid, 'INSERT') as can_insert,
    pg_catalog.has_table_privilege(r.oid, c.oid, 'UPDATE') as can_update,
    pg_catalog.has_table_privilege(r.oid, c.oid, 'DELETE') as can_delete,
    pg_catalog.has_any_column_privilege(r.oid, c.oid, 'SELECT') as can_select_any_column,
    pg_catalog.has_any_column_privilege(r.oid, c.oid, 'INSERT') as can_insert_any_column,
    pg_catalog.has_any_column_privilege(r.oid, c.oid, 'UPDATE') as can_update_any_column,
    r.rolbypassrls as bypasses_rls
  from pg_catalog.pg_class c
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  cross join pg_catalog.pg_roles r
  where n.nspname = 'public' and c.relname in (select name from expected)
    and r.rolname in ('anon', 'authenticated', 'service_role')
),
column_privileges as (
  select table_name, column_name, grantee, privilege_type
  from information_schema.column_privileges
  where table_schema = 'public' and table_name in (select name from expected)
    and grantee in ('PUBLIC', 'anon', 'authenticated', 'service_role')
),
functions as (
  select p.proname as function_name, pg_catalog.pg_get_function_identity_arguments(p.oid) as arguments,
    p.prosecdef as security_definer, p.proconfig as configuration,
    pg_catalog.md5(pg_catalog.pg_get_functiondef(p.oid)) as definition_hash,
    case when exists (select 1 from pg_catalog.pg_roles where rolname = 'anon')
      then pg_catalog.has_function_privilege('anon', p.oid, 'EXECUTE') end as anon_execute,
    case when exists (select 1 from pg_catalog.pg_roles where rolname = 'authenticated')
      then pg_catalog.has_function_privilege('authenticated', p.oid, 'EXECUTE') end as authenticated_execute,
    case when exists (select 1 from pg_catalog.pg_roles where rolname = 'service_role')
      then pg_catalog.has_function_privilege('service_role', p.oid, 'EXECUTE') end as service_execute
  from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname in (
    'bbb_load_is_owner', 'bbb_load_is_company_admin', 'bbb_load_is_company_member',
    'bbb_load_active_member', 'bbb_load_submit', 'bbb_load_submit_before_item_archive',
    'bbb_load_provision_member', 'bbb_load_is_archive_owner', 'bbb_load_set_history_archived',
    'bbb_load_set_item_archived', 'bbb_load_list_members', 'bbb_load_lock_items',
    'bbb_load_guard_crew_insert'
  )
),
archive_columns as (
  select c.relname as table_name, a.attname as archive_column
  from pg_catalog.pg_attribute a join pg_catalog.pg_class c on c.oid = a.attrelid
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname in ('bbb_load_companies', 'bbb_load_crew',
    'bbb_load_members', 'bbb_load_records')
    and a.attname in ('archived_at', 'archived_by') and a.attnum > 0 and not a.attisdropped
),
triggers as (
  select c.relname as table_name, t.tgname as trigger_name, t.tgenabled as enabled
  from pg_catalog.pg_trigger t join pg_catalog.pg_class c on c.oid = t.tgrelid
  join pg_catalog.pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public' and c.relname in ('bbb_load_companies', 'bbb_load_crew', 'bbb_load_members')
    and not t.tgisinternal
)
select pg_catalog.jsonb_pretty(pg_catalog.jsonb_build_object(
  'database', current_database(),
  'server_version', current_setting('server_version'),
  'tables', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) order by t.name) from tables t), '[]'::jsonb),
  'policies', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p) order by p.tablename, p.policyname) from policies p), '[]'::jsonb),
  'table_privileges', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p) order by p.table_name, p.role_name) from table_privileges p), '[]'::jsonb),
  'column_privileges', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(p) order by p.table_name, p.column_name, p.grantee, p.privilege_type) from column_privileges p), '[]'::jsonb),
  'functions', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(f) order by f.function_name, f.arguments) from functions f), '[]'::jsonb),
  'archive_columns', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(a) order by a.table_name, a.archive_column) from archive_columns a), '[]'::jsonb),
  'triggers', coalesce((select pg_catalog.jsonb_agg(pg_catalog.to_jsonb(t) order by t.table_name, t.trigger_name) from triggers t), '[]'::jsonb)
)) as load_log_preflight;
