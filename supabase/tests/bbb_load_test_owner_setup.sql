-- Test project only. This does not install the Load Log migrations.
begin;

do $$
begin
  if exists (select 1 from auth.users)
    or exists (select 1 from storage.objects)
    or exists (
      select 1 from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
    )
    or exists (
      select 1 from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and left(p.proname, 4) = 'bbb_'
    ) then
    raise exception 'Test project is not empty; stop and inspect it before proceeding';
  end if;
end;
$$;

create table public.bbb_owners (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.bbb_owners enable row level security;
revoke all on public.bbb_owners from public, anon, authenticated;
grant select on public.bbb_owners to authenticated, service_role;
create policy bbb_owner_read_own on public.bbb_owners
  for select to authenticated using (user_id = (select auth.uid()));

commit;
