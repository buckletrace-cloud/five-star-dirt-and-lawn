-- REVIEW ONLY. Requires the owner gate and the current Five Star load, fleet, PID,
-- history and owner-management scripts. Do not apply without the review in SUPABASE_SETUP.md.
begin;

alter table public.five_star_loads
  add column archived_at timestamptz,
  add column archived_by uuid,
  add constraint five_star_load_archive_pair
    check ((archived_at is null) = (archived_by is null));

create table public.five_star_load_archive_events (
  id bigint generated always as identity primary key,
  load_id uuid not null references public.five_star_loads(id),
  actor_id uuid not null,
  archived boolean not null,
  created_at timestamptz not null default now()
);
alter table public.five_star_load_archive_events enable row level security;
revoke all on public.five_star_load_archive_events from public, anon, authenticated, service_role;

revoke all on public.five_star_loads from public, anon, authenticated;
create policy five_star_load_active_read on public.five_star_loads
  as restrictive for select to authenticated using (archived_at is null);
create policy five_star_load_active_insert on public.five_star_loads
  as restrictive for insert to authenticated with check (archived_at is null and archived_by is null);
create policy five_star_load_active_update on public.five_star_loads
  as restrictive for update to authenticated
  using (archived_at is null) with check (archived_at is null and archived_by is null);

create function public.five_star_load_protect_archive()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Loads must be archived, not deleted' using errcode = '42501';
  end if;
  if current_user in ('anon', 'authenticated') and
    (new.archived_at is distinct from old.archived_at or new.archived_by is distinct from old.archived_by) then
    raise exception 'Use the load archive function' using errcode = '42501';
  end if;
  if old.archived_at is not null and new.archived_at is not distinct from old.archived_at then
    raise exception 'Restore the load before changing it' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.five_star_load_protect_archive() from public, anon, authenticated;
create trigger five_star_load_protect_archive before update or delete on public.five_star_loads
  for each row execute function public.five_star_load_protect_archive();

create function public.five_star_archived_loads()
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.five_star_history_archive_owner() then
    raise exception 'Designated Five Star archive owner access is required' using errcode = '42501';
  end if;
  return query select to_jsonb(l) || jsonb_build_object('edit_version', md5(to_jsonb(l)::text))
    from public.five_star_loads l where l.archived_at is not null order by l.created_at desc, l.id;
end;
$$;
revoke all on function public.five_star_archived_loads() from public, anon, authenticated;
grant execute on function public.five_star_archived_loads() to authenticated;

create function public.five_star_set_load_archived(p_id uuid, p_version text, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare previous public.five_star_loads;
begin
  perform public.five_star_lock_history_archive_owner();
  if p_id is null or p_version is null or p_archived is null then
    raise exception 'A load, version and archive action are required' using errcode = '22023';
  end if;
  select * into previous from public.five_star_loads where id = p_id for update;
  if not found or (previous.archived_at is not null) is not distinct from p_archived then
    raise exception 'Load not found or archive status changed' using errcode = 'P0002';
  end if;
  if p_version is distinct from md5(to_jsonb(previous)::text) then
    raise exception 'This load changed. Refresh before continuing.' using errcode = '40001';
  end if;
  update public.five_star_loads
    set archived_at = case when p_archived then now() else null end,
        archived_by = case when p_archived then (select auth.uid()) else null end
    where id = p_id;
  insert into public.five_star_load_archive_events (load_id, actor_id, archived)
    values (p_id, (select auth.uid()), p_archived);
end;
$$;
revoke all on function public.five_star_set_load_archived(uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.five_star_set_load_archived(uuid, text, boolean) to authenticated;

create or replace function public.five_star_list_loads()
returns table (id uuid, created_at timestamptz, first_name text, last_name text, pid integer, address text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.five_star_admins where user_id = (select auth.uid())) then
    raise exception 'Five Star Admin access is required' using errcode = '42501';
  end if;
  return query select l.id, l.created_at, c.first_name, c.last_name, p.pid, p.address
    from public.five_star_loads l
    join public.five_star_crew c on c.id = l.crew_id
    join public.five_star_lawn_properties p on p.id = l.property_id
    where l.archived_at is null order by l.created_at desc, l.id desc;
end;
$$;
revoke all on function public.five_star_list_loads() from public, anon, authenticated;
grant execute on function public.five_star_list_loads() to authenticated;

create or replace function public.five_star_my_loads(p_start timestamptz, p_end timestamptz)
returns table (id uuid, created_at timestamptz, pickup_pid integer, pickup_address text,
  pickup_at timestamptz, dropoff_pid integer, dropoff_address text, dropoff_at timestamptz,
  resource text, truck_number text, dot_number text, first_name text, last_name text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not ('Load Log' = any(public.five_star_my_sections())) then
    raise exception 'Load Log access is required' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end <= p_start or p_end - p_start > interval '26 hours' then
    raise exception 'Invalid day range';
  end if;
  return query select l.id, l.created_at, coalesce(l.pickup_pid_snapshot, pickup.pid), pickup.address, l.pickup_at,
    coalesce(l.dropoff_pid_snapshot, destination.pid), destination.address, l.dropoff_at, l.resource, l.truck_number, l.dot_number, c.first_name, c.last_name
    from public.five_star_loads l
    join public.five_star_crew_accounts a on a.profile_id = l.crew_id and a.user_id = (select auth.uid())
    join public.five_star_crew c on c.id = l.crew_id
    join public.five_star_lawn_properties destination on destination.id = l.property_id
    left join public.five_star_lawn_properties pickup on pickup.id = l.pickup_property_id
    where l.archived_at is null and l.created_at >= p_start and l.created_at < p_end
    order by l.created_at desc, l.id desc;
end;
$$;
revoke all on function public.five_star_my_loads(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.five_star_my_loads(timestamptz, timestamptz) to authenticated;

create or replace function public.five_star_list_detailed_loads()
returns table (id uuid, created_at timestamptz, first_name text, last_name text, pid integer, address text,
  pickup_pid integer, pickup_address text, pickup_at timestamptz, dropoff_at timestamptz,
  resource text, truck_number text, dot_number text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.five_star_admins where user_id = (select auth.uid())) then
    raise exception 'Five Star Admin access is required' using errcode = '42501';
  end if;
  return query select l.id, l.created_at, c.first_name, c.last_name, coalesce(l.dropoff_pid_snapshot, destination.pid), destination.address,
    coalesce(l.pickup_pid_snapshot, pickup.pid), pickup.address, l.pickup_at, l.dropoff_at, l.resource, l.truck_number, l.dot_number
    from public.five_star_loads l
    join public.five_star_crew c on c.id = l.crew_id
    join public.five_star_lawn_properties destination on destination.id = l.property_id
    left join public.five_star_lawn_properties pickup on pickup.id = l.pickup_property_id
    where l.archived_at is null order by l.created_at desc, l.id desc;
end;
$$;
revoke all on function public.five_star_list_detailed_loads() from public, anon, authenticated;
grant execute on function public.five_star_list_detailed_loads() to authenticated;

create or replace function public.five_star_load_history(p_start timestamptz, p_end timestamptz)
returns table (id uuid, crew_id uuid, created_at timestamptz, first_name text, last_name text,
  pickup_pid integer, pickup_address text, pickup_at timestamptz,
  dropoff_pid integer, dropoff_address text, dropoff_at timestamptz,
  resource text, truck_number text, dot_number text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.five_star_admins where user_id = (select auth.uid())) then
    raise exception 'Five Star Admin access is required' using errcode = '42501';
  end if;
  if p_start is null or p_end is null or p_end <= p_start or p_end - p_start > interval '32 days' then
    raise exception 'Select a valid date range' using errcode = '22023';
  end if;
  return query select l.id, l.crew_id, l.created_at, c.first_name, c.last_name,
    coalesce(l.pickup_pid_snapshot, pickup.pid), pickup.address, l.pickup_at,
    coalesce(l.dropoff_pid_snapshot, destination.pid), destination.address, l.dropoff_at,
    l.resource, l.truck_number, l.dot_number
    from public.five_star_loads l
    join public.five_star_crew c on c.id = l.crew_id
    join public.five_star_lawn_properties destination on destination.id = l.property_id
    left join public.five_star_lawn_properties pickup on pickup.id = l.pickup_property_id
    where l.archived_at is null
      and coalesce(l.pickup_at, l.created_at) >= p_start and coalesce(l.pickup_at, l.created_at) < p_end;
end;
$$;
revoke all on function public.five_star_load_history(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.five_star_load_history(timestamptz, timestamptz) to authenticated;

create or replace function public.bbb_owner_load_records()
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.bbb_owner_accounts where user_id = (select auth.uid())) then
    raise exception 'BBB owner access is required' using errcode = '42501';
  end if;
  return query select to_jsonb(l) || jsonb_build_object('edit_version', md5(to_jsonb(l)::text))
    from public.five_star_loads l where l.archived_at is null order by l.created_at desc, l.id;
end;
$$;
revoke all on function public.bbb_owner_load_records() from public, anon, authenticated;
grant execute on function public.bbb_owner_load_records() to authenticated;

-- Superseded entry points must not become an alternate archived-record lookup.
revoke all on function public.five_star_add_load(uuid, text) from public, anon, authenticated;
revoke all on function public.five_star_add_detailed_load(uuid, timestamptz, uuid, timestamptz, text, text)
  from public, anon, authenticated;

create or replace function public.five_star_add_truck_load(
  p_pickup_id uuid, p_pickup_at timestamptz, p_dropoff_id uuid,
  p_dropoff_at timestamptz, p_resource text, p_request_id text,
  p_truck_id uuid, p_truck_number text, p_dot_number text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_crew_id uuid; v_load public.five_star_loads%rowtype; v_truck public.five_star_trucks%rowtype;
begin
  if not ('Load Log' = any(public.five_star_my_sections())) then
    raise exception 'Load Log access is required' using errcode = '42501';
  end if;
  select a.profile_id into v_crew_id from public.five_star_crew_accounts a
    where a.user_id = (select auth.uid());
  if v_crew_id is null then raise exception 'Crew sign-in is required' using errcode = '42501'; end if;
  if p_pickup_id is null or p_dropoff_id is null or p_pickup_at is null or p_dropoff_at is null
      or p_dropoff_at < p_pickup_at or p_resource is null or p_truck_id is null
      or p_truck_number is null or p_dot_number is null or p_request_id is null
      or length(p_request_id) not between 1 and 128 then
    raise exception 'Invalid load details';
  end if;
  select * into v_load from public.five_star_loads l
    where l.crew_id = v_crew_id and l.request_id = p_request_id for share;
  if not found then
    if not exists (select 1 from public.five_star_load_resources r where r.name = p_resource) then
      raise exception 'Select an available Five Star resource';
    end if;
    select * into v_truck from public.five_star_trucks t where t.id = p_truck_id for share;
    if not found or v_truck.truck_number is distinct from p_truck_number or v_truck.dot_number is distinct from p_dot_number then
      raise exception 'Truck details changed. Refresh and select the truck again.';
    end if;
    insert into public.five_star_loads
      (crew_id, property_id, pickup_property_id, pickup_at, dropoff_at, resource, truck_id, truck_number, dot_number, request_id)
      values (v_crew_id, p_dropoff_id, p_pickup_id, p_pickup_at, p_dropoff_at, p_resource,
        v_truck.id, v_truck.truck_number, v_truck.dot_number, p_request_id)
      on conflict (crew_id, request_id) do nothing;
    select * into v_load from public.five_star_loads l
      where l.crew_id = v_crew_id and l.request_id = p_request_id for share;
  end if;
  if v_load.archived_at is not null then
    raise exception 'Load unavailable. Ask a manager before retrying.' using errcode = 'P0002';
  end if;
  if v_load.pickup_property_id is distinct from p_pickup_id or v_load.property_id is distinct from p_dropoff_id
    or v_load.pickup_at is distinct from p_pickup_at or v_load.dropoff_at is distinct from p_dropoff_at
    or v_load.resource is distinct from p_resource or v_load.truck_id is distinct from p_truck_id
    or v_load.truck_number is distinct from p_truck_number or v_load.dot_number is distinct from p_dot_number then
    raise exception 'Load request already used for different details';
  end if;
  return v_load.id;
end;
$$;
revoke all on function public.five_star_add_truck_load(uuid, timestamptz, uuid, timestamptz, text, text, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.five_star_add_truck_load(uuid, timestamptz, uuid, timestamptz, text, text, uuid, text, text)
  to authenticated;

create or replace function public.bbb_owner_save_load(p_id uuid, p_version text, p_values jsonb, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  previous public.five_star_loads;
  candidate public.five_star_loads;
  saved public.five_star_loads;
  pickup public.five_star_lawn_properties;
  destination public.five_star_lawn_properties;
  existed boolean;
begin
  if not exists (select 1 from public.bbb_owner_accounts where user_id = (select auth.uid())) then
    raise exception 'BBB owner access is required' using errcode = '42501';
  end if;
  if p_id is null or p_values is null or jsonb_typeof(p_values) <> 'object'
    or (p_values - array['crew_id','pickup_property_id','property_id','pickup_at','dropoff_at','resource','truck_number','dot_number']) <> '{}'::jsonb
    or p_reason is null or length(btrim(p_reason)) not between 1 and 1000 then
    raise exception 'Enter valid load details and an edit reason' using errcode = '22023';
  end if;
  select * into previous from public.five_star_loads where id = p_id for update;
  existed := found;
  if existed and previous.archived_at is not null then
    raise exception 'This load is no longer available' using errcode = 'P0002';
  elsif existed and p_version is distinct from md5(to_jsonb(previous)::text) then
    raise exception 'This load changed. Refresh before saving.' using errcode = '40001';
  elsif not existed and p_version is not null then
    raise exception 'This load is no longer available' using errcode = 'P0002';
  end if;
  candidate := jsonb_populate_record(null::public.five_star_loads, p_values);
  if candidate.crew_id is null or not exists (select 1 from public.five_star_crew where id = candidate.crew_id)
    or candidate.pickup_at is null or candidate.dropoff_at is null or candidate.dropoff_at < candidate.pickup_at
    or candidate.resource is null or length(btrim(candidate.resource)) not between 1 and 100
    or candidate.truck_number is null or length(btrim(candidate.truck_number)) not between 1 and 60
    or candidate.dot_number is null or length(btrim(candidate.dot_number)) not between 1 and 60 then
    raise exception 'Select a crew member and enter valid times, material, truck and DOT numbers' using errcode = '22023';
  end if;
  if existed and candidate.crew_id is distinct from previous.crew_id then
    raise exception 'The original load driver cannot be reassigned' using errcode = '22023';
  end if;
  select * into pickup from public.five_star_lawn_properties where id = candidate.pickup_property_id;
  select * into destination from public.five_star_lawn_properties where id = candidate.property_id;
  if pickup.id is null or destination.id is null
    or ((not existed or candidate.pickup_property_id is distinct from previous.pickup_property_id) and pickup.property_type is distinct from 'Haul')
    or ((not existed or candidate.property_id is distinct from previous.property_id) and destination.property_type is distinct from 'Haul') then
    raise exception 'Select valid Haul pickup and drop-off properties' using errcode = '22023';
  end if;
  if existed then
    update public.five_star_loads set
      pickup_property_id = candidate.pickup_property_id, property_id = candidate.property_id,
      pickup_at = candidate.pickup_at, dropoff_at = candidate.dropoff_at,
      resource = btrim(candidate.resource), truck_number = btrim(candidate.truck_number), dot_number = btrim(candidate.dot_number),
      truck_id = case when candidate.truck_number = previous.truck_number and candidate.dot_number = previous.dot_number then previous.truck_id else null end,
      pickup_pid_snapshot = case when candidate.pickup_property_id = previous.pickup_property_id then previous.pickup_pid_snapshot else pickup.pid end,
      dropoff_pid_snapshot = case when candidate.property_id = previous.property_id then previous.dropoff_pid_snapshot else destination.pid end
      where id = p_id returning * into saved;
  else
    insert into public.five_star_loads
      (id, crew_id, request_id, pickup_property_id, property_id, pickup_at, dropoff_at, resource, truck_number, dot_number,
       pickup_pid_snapshot, dropoff_pid_snapshot)
      values (p_id, candidate.crew_id, 'owner:' || p_id::text, pickup.id, destination.id,
        candidate.pickup_at, candidate.dropoff_at, btrim(candidate.resource), btrim(candidate.truck_number),
        btrim(candidate.dot_number), pickup.pid, destination.pid) returning * into saved;
  end if;
  insert into public.bbb_load_changes (record_id, actor_id, reason, before_values, after_values)
    values (p_id, (select auth.uid()), btrim(p_reason), case when existed then to_jsonb(previous) else null end, to_jsonb(saved));
  return p_id;
end;
$$;
revoke all on function public.bbb_owner_save_load(uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.bbb_owner_save_load(uuid, text, jsonb, text) to authenticated;

commit;
