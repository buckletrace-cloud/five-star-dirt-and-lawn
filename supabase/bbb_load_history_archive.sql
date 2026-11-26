-- Apply after bbb_load_workflow.sql in the Five Star project.
begin;

create table if not exists public.bbb_load_archive_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references public.bbb_owners(user_id)
);
alter table public.bbb_load_archive_owner enable row level security;
revoke all on public.bbb_load_archive_owner from public, anon, authenticated;

create or replace function public.bbb_load_is_archive_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bbb_load_archive_owner
    where user_id = (select auth.uid())) and public.bbb_load_is_owner();
$$;
revoke all on function public.bbb_load_is_archive_owner() from public, anon, authenticated;
grant execute on function public.bbb_load_is_archive_owner() to authenticated;

alter table public.bbb_load_records
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references auth.users(id);

create table if not exists public.bbb_load_history_archive_events (
  id bigint generated always as identity primary key,
  load_id uuid not null references public.bbb_load_records(id),
  actor_id uuid not null references auth.users(id),
  archived boolean not null,
  created_at timestamptz not null default now()
);
alter table public.bbb_load_history_archive_events enable row level security;
revoke all on public.bbb_load_history_archive_events from public, anon, authenticated;
grant select on public.bbb_load_history_archive_events to authenticated;
drop policy if exists bbb_load_history_archive_owner_read on public.bbb_load_history_archive_events;
create policy bbb_load_history_archive_owner_read on public.bbb_load_history_archive_events
  for select to authenticated using (public.bbb_load_is_archive_owner());

drop policy if exists bbb_load_records_admin_read on public.bbb_load_records;
create policy bbb_load_records_admin_read on public.bbb_load_records
  for select to authenticated
  using (public.bbb_load_is_archive_owner() or (archived_at is null and public.bbb_load_is_company_admin(company_id)));

create or replace function public.bbb_load_set_history_archived(p_load_id uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not public.bbb_load_is_archive_owner() then
    raise exception 'Designated BBB owner access is required' using errcode = '42501';
  end if;
  if p_load_id is null or p_archived is null then
    raise exception 'A load and archive action are required' using errcode = '22023';
  end if;

  update public.bbb_load_records
  set archived_at = case when p_archived then now() else null end,
      archived_by = case when p_archived then (select auth.uid()) else null end
  where id = p_load_id and (archived_at is not null) is distinct from p_archived;
  if not found then
    raise exception 'Load not found or archive status already changed' using errcode = 'P0002';
  end if;
  insert into public.bbb_load_history_archive_events(load_id, actor_id, archived)
  values (p_load_id, (select auth.uid()), p_archived);
end;
$$;
revoke all on function public.bbb_load_set_history_archived(uuid, boolean) from public, anon, authenticated;
grant execute on function public.bbb_load_set_history_archived(uuid, boolean) to authenticated;

commit;
