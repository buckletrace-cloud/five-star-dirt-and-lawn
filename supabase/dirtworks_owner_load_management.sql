-- Dirtworks owner-only log entry/correction, with immutable before/after history.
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
    from public.dirtworks_crew_logs l order by l.created_at desc, l.id;
end;
$$;

create or replace function public.bbb_owner_save_load(p_id uuid, p_version text, p_values jsonb, p_reason text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  previous public.dirtworks_crew_logs;
  candidate public.dirtworks_crew_logs;
  saved public.dirtworks_crew_logs;
  driver public.dirtworks_crew;
  pickup public.dirtworks_properties;
  destination public.dirtworks_properties;
  existed boolean;
begin
  if not exists (select 1 from public.bbb_owner_accounts where user_id = (select auth.uid())) then
    raise exception 'BBB owner access is required' using errcode = '42501';
  end if;
  if p_id is null or p_values is null or jsonb_typeof(p_values) <> 'object'
    or (p_values - array['crew_id','kind','details','pickup_property_id','dropoff_property_id','pickup_at','dropoff_at','material','truck_number']) <> '{}'::jsonb
    or p_reason is null or length(btrim(p_reason)) not between 1 and 1000 then
    raise exception 'Enter valid log details and an edit reason' using errcode = '22023';
  end if;
  select * into previous from public.dirtworks_crew_logs where id = p_id for update;
  existed := found;
  if existed and p_version is distinct from md5(to_jsonb(previous)::text) then
    raise exception 'This log changed. Refresh before saving.' using errcode = '40001';
  elsif not existed and p_version is not null then
    raise exception 'This log is no longer available' using errcode = 'P0002';
  end if;
  candidate := jsonb_populate_record(null::public.dirtworks_crew_logs, p_values);
  select * into driver from public.dirtworks_crew where id = candidate.crew_id;
  if driver.id is null or candidate.kind is null or candidate.kind not in ('Log Load', 'Operator')
    or candidate.details is null or length(btrim(candidate.details)) not between 1 and 2000 then
    raise exception 'Select a crew member and enter valid log details' using errcode = '22023';
  end if;
  if existed and (candidate.crew_id is distinct from previous.crew_id or candidate.kind is distinct from previous.kind) then
    raise exception 'The original crew member and log type cannot be reassigned' using errcode = '22023';
  end if;
  if candidate.kind = 'Log Load' then
    select * into pickup from public.dirtworks_properties where id = candidate.pickup_property_id;
    select * into destination from public.dirtworks_properties where id = candidate.dropoff_property_id;
    if pickup.id is null or destination.id is null
      or candidate.pickup_at is null or candidate.dropoff_at is null or candidate.dropoff_at < candidate.pickup_at
      or candidate.material is null or length(btrim(candidate.material)) not between 1 and 100
      or candidate.truck_number is null or length(btrim(candidate.truck_number)) not between 1 and 60 then
      raise exception 'Enter valid pickup, drop-off, times, material and truck details' using errcode = '22023';
    end if;
  end if;
  if existed then
    update public.dirtworks_crew_logs set
      details = btrim(candidate.details),
      pickup_property_id = case when candidate.kind = 'Log Load' then pickup.id else previous.pickup_property_id end,
      dropoff_property_id = case when candidate.kind = 'Log Load' then destination.id else previous.dropoff_property_id end,
      pickup_at = case when candidate.kind = 'Log Load' then candidate.pickup_at else previous.pickup_at end,
      dropoff_at = case when candidate.kind = 'Log Load' then candidate.dropoff_at else previous.dropoff_at end,
      material = case when candidate.kind = 'Log Load' then btrim(candidate.material) else previous.material end,
      truck_number = case when candidate.kind = 'Log Load' then btrim(candidate.truck_number) else previous.truck_number end,
      pickup_pid = case when candidate.kind = 'Log Load' and pickup.id is distinct from previous.pickup_property_id then pickup.pid else previous.pickup_pid end,
      pickup_name = case when candidate.kind = 'Log Load' and pickup.id is distinct from previous.pickup_property_id then pickup.name else previous.pickup_name end,
      pickup_address = case when candidate.kind = 'Log Load' and pickup.id is distinct from previous.pickup_property_id then pickup.address else previous.pickup_address end,
      dropoff_pid = case when candidate.kind = 'Log Load' and destination.id is distinct from previous.dropoff_property_id then destination.pid else previous.dropoff_pid end,
      dropoff_name = case when candidate.kind = 'Log Load' and destination.id is distinct from previous.dropoff_property_id then destination.name else previous.dropoff_name end,
      dropoff_address = case when candidate.kind = 'Log Load' and destination.id is distinct from previous.dropoff_property_id then destination.address else previous.dropoff_address end
      where id = p_id returning * into saved;
  else
    insert into public.dirtworks_crew_logs
      (id, crew_id, user_id, kind, details, load_request_id, driver_name, pickup_property_id, pickup_pid, pickup_name,
       pickup_address, pickup_at, dropoff_property_id, dropoff_pid, dropoff_name, dropoff_address, dropoff_at, material, truck_number,
       equipment_type, equipment_brand, equipment_model, equipment_serial)
      select p_id, driver.id, (select auth.uid()), candidate.kind, btrim(candidate.details), 'owner:' || p_id::text,
        concat_ws(' ', driver.first_name, driver.last_name), pickup.id, pickup.pid, pickup.name, pickup.address,
        candidate.pickup_at, destination.id, destination.pid, destination.name, destination.address,
        candidate.dropoff_at, candidate.material,
        case when candidate.kind = 'Operator' then t.truck_number else candidate.truck_number end,
        e.name, e.brand, e.model, e.serial_number
      from (select 1) dummy
      left join public.dirtworks_trucks t on t.id = driver.truck_id
      left join public.dirtworks_equipment_items e on e.id = driver.equipment_item_id
      returning * into saved;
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
