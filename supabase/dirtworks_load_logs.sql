-- Run only in Dirtworks, after the crew assignments, property and materials scripts.
begin;

alter table public.dirtworks_crew_logs
  add column if not exists load_request_id text,
  add column if not exists driver_name text,
  add column if not exists pickup_property_id uuid,
  add column if not exists pickup_pid text,
  add column if not exists pickup_name text,
  add column if not exists pickup_address text,
  add column if not exists pickup_at timestamptz,
  add column if not exists dropoff_property_id uuid,
  add column if not exists dropoff_pid text,
  add column if not exists dropoff_name text,
  add column if not exists dropoff_address text,
  add column if not exists dropoff_at timestamptz,
  add column if not exists material text;

create unique index if not exists dirtworks_crew_load_request_unique
  on public.dirtworks_crew_logs (crew_id, load_request_id)
  where load_request_id is not null;

create or replace function public.dirtworks_load_property_choices()
returns table (id uuid, pid text, name text, address text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.dirtworks_crew_accounts where user_id = (select auth.uid())) then
    raise exception 'A linked crew account is required' using errcode = '42501';
  end if;
  return query select p.id, p.pid, p.name, p.address
    from public.dirtworks_properties p where p.status = 'Active' order by p.pid, p.id;
end;
$$;
revoke all on function public.dirtworks_load_property_choices() from public, anon, authenticated;
grant execute on function public.dirtworks_load_property_choices() to authenticated;

create or replace function public.dirtworks_add_load_log(
  p_pickup_id uuid, p_pickup_at timestamptz, p_dropoff_id uuid,
  p_dropoff_at timestamptz, p_material text, p_request_id text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_crew public.dirtworks_crew%rowtype;
  v_log public.dirtworks_crew_logs%rowtype;
  v_pickup public.dirtworks_properties%rowtype;
  v_dropoff public.dirtworks_properties%rowtype;
  v_material text := regexp_replace(p_material, E'^\\s+|\\s+$', '', 'g');
begin
  select c.* into v_crew from public.dirtworks_crew_accounts a
    join public.dirtworks_crew c on c.id = a.crew_id where a.user_id = (select auth.uid());
  if not found then raise exception 'A linked crew account is required' using errcode = '42501'; end if;
  if p_pickup_id is null or p_dropoff_id is null or p_pickup_at is null or p_dropoff_at is null
    or p_dropoff_at < p_pickup_at or v_material is null or length(v_material) not between 1 and 100
    or p_request_id is null or length(p_request_id) not between 1 and 128 then
    raise exception 'Enter valid load details' using errcode = '22023';
  end if;
  select * into v_log from public.dirtworks_crew_logs
    where crew_id = v_crew.id and load_request_id = p_request_id;
  if found then
    if v_log.user_id is distinct from (select auth.uid())
      or v_log.pickup_property_id is distinct from p_pickup_id
      or v_log.dropoff_property_id is distinct from p_dropoff_id
      or v_log.pickup_at is distinct from p_pickup_at or v_log.dropoff_at is distinct from p_dropoff_at
      or v_log.material is distinct from v_material then
      raise exception 'Load request already used for different details' using errcode = '22023';
    end if;
    return v_log.id;
  end if;
  if not exists (select 1 from public.dirtworks_materials where name = v_material) then
    raise exception 'Material is unavailable; reopen Log Load to refresh the list' using errcode = '22023';
  end if;
  select * into v_pickup from public.dirtworks_properties where id = p_pickup_id and status = 'Active';
  if not found then raise exception 'Pickup property is unavailable' using errcode = '22023'; end if;
  select * into v_dropoff from public.dirtworks_properties where id = p_dropoff_id and status = 'Active';
  if not found then raise exception 'Drop-off property is unavailable' using errcode = '22023'; end if;
  insert into public.dirtworks_crew_logs
    (crew_id, user_id, kind, details, load_request_id, driver_name, pickup_property_id, pickup_pid,
     pickup_name, pickup_address, pickup_at, dropoff_property_id, dropoff_pid, dropoff_name,
     dropoff_address, dropoff_at, material, truck_number, equipment_type, equipment_brand,
     equipment_model, equipment_serial)
    select v_crew.id, (select auth.uid()), 'Log Load', 'Load logged', p_request_id,
      concat_ws(' ', v_crew.first_name, v_crew.last_name), v_pickup.id, v_pickup.pid,
      v_pickup.name, v_pickup.address, p_pickup_at, v_dropoff.id, v_dropoff.pid,
      v_dropoff.name, v_dropoff.address, p_dropoff_at, v_material, t.truck_number,
      e.name, e.brand, e.model, e.serial_number
    from (select 1) dummy
    left join public.dirtworks_trucks t on t.id = v_crew.truck_id
    left join public.dirtworks_equipment_items e on e.id = v_crew.equipment_item_id
    on conflict (crew_id, load_request_id) where load_request_id is not null do nothing;
  select * into v_log from public.dirtworks_crew_logs
    where crew_id = v_crew.id and load_request_id = p_request_id;
  if v_log.user_id is distinct from (select auth.uid())
    or v_log.pickup_property_id is distinct from p_pickup_id
    or v_log.dropoff_property_id is distinct from p_dropoff_id
    or v_log.pickup_at is distinct from p_pickup_at or v_log.dropoff_at is distinct from p_dropoff_at
    or v_log.material is distinct from v_material then
    raise exception 'Load request already used for different details' using errcode = '22023';
  end if;
  return v_log.id;
end;
$$;
revoke all on function public.dirtworks_add_load_log(uuid, timestamptz, uuid, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.dirtworks_add_load_log(uuid, timestamptz, uuid, timestamptz, text, text) to authenticated;

commit;
