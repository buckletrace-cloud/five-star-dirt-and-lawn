-- Five Star owner-only load entry/correction, with immutable before/after history.
begin;
create table if not exists public.bbb_load_changes (
  id uuid primary key default gen_random_uuid(),
  record_id uuid not null,
  actor_id uuid not null references auth.users(id),
  changed_at timestamptz not null default now(),
  reason text not null check (length(btrim(reason)) between 1 and 1000),
  before_values jsonb,
  after_values jsonb not null
);
alter table public.bbb_load_changes enable row level security;
revoke all on public.bbb_load_changes from public, anon, authenticated;

create or replace function public.bbb_owner_load_records()
returns setof jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.bbb_owner_accounts where user_id = (select auth.uid())) then
    raise exception 'BBB owner access is required' using errcode = '42501';
  end if;
  return query select to_jsonb(l) || jsonb_build_object('edit_version', md5(to_jsonb(l)::text))
    from public.five_star_loads l order by l.created_at desc, l.id;
end;
$$;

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
  if existed and p_version is distinct from md5(to_jsonb(previous)::text) then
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
revoke all on function public.bbb_owner_load_records() from public, anon, authenticated;
revoke all on function public.bbb_owner_save_load(uuid, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.bbb_owner_load_records(), public.bbb_owner_save_load(uuid, text, jsonb, text) to authenticated;
commit;
