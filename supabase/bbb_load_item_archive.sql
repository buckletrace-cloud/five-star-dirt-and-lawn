-- Draft only. Apply once after bbb_load_history_archive.sql and
-- bbb_load_account_provisioning.sql, with the matching function and UI.
begin;

alter table public.bbb_load_companies add column if not exists archived_at timestamptz;
alter table public.bbb_load_crew add column if not exists archived_at timestamptz;
alter table public.bbb_load_members add column if not exists archived_at timestamptz;

create table if not exists public.bbb_load_item_archive_events (
  id bigint generated always as identity primary key,
  item_type text not null check (item_type in ('company', 'crew', 'user')),
  item_id uuid not null,
  company_id uuid not null references public.bbb_load_companies(id),
  actor_id uuid not null references auth.users(id),
  archived boolean not null,
  created_at timestamptz not null default now()
);
alter table public.bbb_load_item_archive_events enable row level security;
revoke all on public.bbb_load_item_archive_events from public, anon, authenticated;
grant select on public.bbb_load_item_archive_events to authenticated;
create policy bbb_load_item_archive_events_owner on public.bbb_load_item_archive_events
  for select to authenticated using (public.bbb_load_is_owner());

-- Every operation which creates access, submits a load, or changes archive
-- state takes the same transaction lock before checking authorization.
create or replace function public.bbb_load_lock_items()
returns void language sql volatile security definer set search_path = '' as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('bbb_load_items', 0));
$$;
revoke all on function public.bbb_load_lock_items() from public, anon, authenticated, service_role;

create or replace function public.bbb_load_active_member(p_user uuid, p_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bbb_load_members m
    join public.bbb_load_companies c on c.id = m.company_id
    left join public.bbb_load_crew cr on cr.id = m.crew_id and cr.company_id = m.company_id
    where m.user_id = p_user and m.company_id = p_company and m.archived_at is null
      and c.archived_at is null and (m.role = 'admin' or cr.archived_at is null and cr.id is not null)
  );
$$;
revoke all on function public.bbb_load_active_member(uuid, uuid) from public, anon, authenticated;

create or replace function public.bbb_load_is_company_admin(company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.bbb_load_is_owner() or (
    public.bbb_load_active_member((select auth.uid()), company) and exists (
      select 1 from public.bbb_load_members m
      where m.user_id = (select auth.uid()) and m.company_id = company and m.role = 'admin'
    )
  );
$$;
create or replace function public.bbb_load_is_company_member(company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.bbb_load_is_owner() or public.bbb_load_active_member((select auth.uid()), company);
$$;

drop policy if exists bbb_load_members_self on public.bbb_load_members;
create policy bbb_load_members_self on public.bbb_load_members for select to authenticated
  using (user_id = (select auth.uid()) and public.bbb_load_is_company_member(company_id));

drop policy if exists bbb_load_crew_admin_read on public.bbb_load_crew;
create policy bbb_load_crew_admin_read on public.bbb_load_crew for select to authenticated
  using (public.bbb_load_is_company_admin(company_id) or (
    archived_at is null and public.bbb_load_is_company_member(company_id) and exists (
      select 1 from public.bbb_load_members
      where user_id = (select auth.uid()) and crew_id = bbb_load_crew.id
    )
  ));

-- Owner policies from bbb_load_companies.sql otherwise allow crew insertion
-- even into archived companies. The trigger also serializes admin inserts.
create or replace function public.bbb_load_guard_crew_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.bbb_load_lock_items();
  if (select auth.uid()) is null or not public.bbb_load_is_company_admin(new.company_id)
    or not exists (select 1 from public.bbb_load_companies where id = new.company_id and archived_at is null) then
    raise exception 'Active company administrator access is required' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.bbb_load_guard_crew_insert() from public, anon, authenticated;
create trigger bbb_load_guard_crew_insert before insert on public.bbb_load_crew
  for each row execute function public.bbb_load_guard_crew_insert();

create or replace function public.bbb_load_provision_member(
  p_actor uuid, p_user uuid, p_company uuid, p_role text, p_crew uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_owner boolean;
begin
  if p_actor is null or p_user is null or p_company is null
    or p_role is null or p_role not in ('admin', 'driver')
    or (p_role = 'admin' and p_crew is not null)
    or (p_role = 'driver' and p_crew is null) then
    raise exception 'Invalid account details' using errcode = '22023';
  end if;
  perform public.bbb_load_lock_items();
  select exists (select 1 from public.bbb_owners where user_id = p_actor) into v_owner;
  if not v_owner and (p_role <> 'driver'
    or not public.bbb_load_active_member(p_actor, p_company)
    or not exists (select 1 from public.bbb_load_members
      where user_id = p_actor and company_id = p_company and role = 'admin')) then
    raise exception 'Cannot create this account' using errcode = '42501';
  end if;
  if exists (select 1 from public.bbb_owners where user_id = p_user)
    or not exists (select 1 from public.bbb_load_companies where id = p_company and archived_at is null)
    or (p_role = 'driver' and not exists (select 1 from public.bbb_load_crew
      where id = p_crew and company_id = p_company and archived_at is null)) then
    raise exception 'Active company and crew are required' using errcode = '22023';
  end if;
  insert into public.bbb_load_members (user_id, company_id, role, crew_id)
    values (p_user, p_company, p_role, p_crew);
end;
$$;

-- Keep the existing load validation and idempotency implementation private.
alter function public.bbb_load_submit(uuid, uuid, uuid, date, text, text, text, time, time, text)
  rename to bbb_load_submit_before_item_archive;
revoke all on function public.bbb_load_submit_before_item_archive(uuid, uuid, uuid, date, text, text, text, time, time, text)
  from public, anon, authenticated, service_role;
create function public.bbb_load_submit(
  p_request_id uuid, p_company_id uuid, p_crew_id uuid, p_date date, p_pid text,
  p_pickup_destination text, p_dropoff_destination text, p_pickup_time time, p_dropoff_time time, p_material text
) returns integer language plpgsql security definer set search_path = '' as $$
begin
  perform public.bbb_load_lock_items();
  if (select auth.uid()) is null
    or not exists (select 1 from public.bbb_load_companies where id = p_company_id and archived_at is null)
    or not exists (select 1 from public.bbb_load_crew
      where id = p_crew_id and company_id = p_company_id and archived_at is null)
    or not (public.bbb_load_is_company_admin(p_company_id) or (
      public.bbb_load_active_member((select auth.uid()), p_company_id)
      and exists (select 1 from public.bbb_load_members where user_id = (select auth.uid())
        and role = 'driver' and company_id = p_company_id and crew_id = p_crew_id)
    )) then
    raise exception 'Active Load Log access is required' using errcode = '42501';
  end if;
  return public.bbb_load_submit_before_item_archive(p_request_id, p_company_id, p_crew_id, p_date,
    p_pid, p_pickup_destination, p_dropoff_destination, p_pickup_time, p_dropoff_time, p_material);
end;
$$;
revoke all on function public.bbb_load_submit(uuid, uuid, uuid, date, text, text, text, time, time, text)
  from public, anon, authenticated;
grant execute on function public.bbb_load_submit(uuid, uuid, uuid, date, text, text, text, time, time, text)
  to authenticated;

create or replace function public.bbb_load_list_members(p_company uuid)
returns table (user_id uuid, role text, crew_id uuid, username text, archived_at timestamptz, effective_active boolean, owner_account boolean)
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not public.bbb_load_is_company_admin(p_company) then
    raise exception 'Company administrator access is required' using errcode = '42501';
  end if;
  return query select m.user_id, m.role, m.crew_id,
    case when u.email ~ '^(6[1-9a-f]|7[0-9a]|3[0-9]|2[de]|5f){3,32}@login[.]bbblog[.]invalid$'
      then pg_catalog.convert_from(pg_catalog.decode(pg_catalog.split_part(u.email, '@', 1), 'hex'), 'UTF8')
      else m.user_id::text end, m.archived_at, public.bbb_load_active_member(m.user_id, m.company_id),
    exists (select 1 from public.bbb_owners o where o.user_id = m.user_id)
    from public.bbb_load_members m join auth.users u on u.id = m.user_id
    where m.company_id = p_company and (public.bbb_load_is_owner() or m.role = 'driver')
    order by m.role, m.user_id;
end;
$$;
revoke all on function public.bbb_load_list_members(uuid) from public, anon, authenticated;
grant execute on function public.bbb_load_list_members(uuid) to authenticated;

create or replace function public.bbb_load_set_item_archived(p_type text, p_id uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_role text;
  v_crew uuid;
  v_changed integer;
begin
  if (select auth.uid()) is null or p_type is null or p_type not in ('company', 'crew', 'user')
    or p_id is null or p_archived is null then
    raise exception 'An item and archive action are required' using errcode = '22023';
  end if;
  perform public.bbb_load_lock_items();
  if p_type = 'company' then
    v_company := p_id;
    if not public.bbb_load_is_owner() then
      raise exception 'Owner access is required' using errcode = '42501';
    end if;
    if p_archived and exists (select 1 from public.bbb_load_members m
      join public.bbb_owners o on o.user_id = m.user_id where m.company_id = p_id) then
      raise exception 'A BBB owner is linked to this company' using errcode = '42501';
    end if;
    update public.bbb_load_companies set archived_at = case when p_archived then now() else null end
      where id = p_id and (archived_at is not null) is distinct from p_archived;
  elsif p_type = 'crew' then
    select company_id into v_company from public.bbb_load_crew where id = p_id;
    if v_company is null or not public.bbb_load_is_company_admin(v_company)
      or not exists (select 1 from public.bbb_load_companies where id = v_company and archived_at is null) then
      raise exception 'Active company administrator access is required' using errcode = '42501';
    end if;
    if p_archived and exists (select 1 from public.bbb_load_members m
      join public.bbb_owners o on o.user_id = m.user_id where m.crew_id = p_id) then
      raise exception 'A BBB owner is linked to this crew profile' using errcode = '42501';
    end if;
    update public.bbb_load_crew set archived_at = case when p_archived then now() else null end
      where id = p_id and (archived_at is not null) is distinct from p_archived;
  else
    select company_id, role, crew_id into v_company, v_role, v_crew
      from public.bbb_load_members where user_id = p_id;
    if v_company is null or not public.bbb_load_is_company_admin(v_company)
      or (not public.bbb_load_is_owner() and v_role <> 'driver')
      or exists (select 1 from public.bbb_owners where user_id = p_id)
      or not exists (select 1 from public.bbb_load_companies where id = v_company and archived_at is null)
      or (not p_archived and v_crew is not null and not exists (
        select 1 from public.bbb_load_crew where id = v_crew and company_id = v_company and archived_at is null)) then
      raise exception 'Cannot change this account' using errcode = '42501';
    end if;
    update public.bbb_load_members set archived_at = case when p_archived then now() else null end
      where user_id = p_id and (archived_at is not null) is distinct from p_archived;
  end if;
  get diagnostics v_changed = row_count;
  if v_changed <> 1 then raise exception 'Item not found or archive status already changed' using errcode = 'P0002'; end if;
  insert into public.bbb_load_item_archive_events (item_type, item_id, company_id, actor_id, archived)
    values (p_type, p_id, v_company, (select auth.uid()), p_archived);
end;
$$;
revoke all on function public.bbb_load_set_item_archived(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.bbb_load_set_item_archived(text, uuid, boolean) to authenticated;
commit;
