-- Load weights and manager-controlled driver load form.
-- Requires the staff, properties, loads and archive-items drafts.
--  * In-Weight / Exit-Weight: whole numbers 0-999999. Amount Hauled = |Exit-Weight - In-Weight|.
--  * Managers (owner, foreman, admin) choose which load fields drivers must fill in.
--    Load date and PID are always required. Unchecked fields are hidden from drivers and stored empty.
--  * The database enforces the current settings when a load is submitted.
begin;

alter table public.ground_breakers_loads
  alter column material_id drop not null,
  alter column material drop not null,
  alter column pickup_local drop not null,
  alter column dropoff_local drop not null,
  add column in_weight integer check (in_weight between 0 and 999999),
  add column exit_weight integer check (exit_weight between 0 and 999999),
  add column amount_hauled integer generated always as (abs(exit_weight - in_weight)) stored;

create table public.ground_breakers_load_form_settings (
  id boolean primary key default true check (id),
  material boolean not null default true,
  pickup boolean not null default true,
  dropoff boolean not null default true,
  in_weight boolean not null default false,
  exit_weight boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.ground_breakers_staff_access(user_id)
);
insert into public.ground_breakers_load_form_settings (id) values (true);
alter table public.ground_breakers_load_form_settings enable row level security;
revoke all on public.ground_breakers_load_form_settings from public, anon, authenticated;
grant select on public.ground_breakers_load_form_settings to authenticated;
create policy ground_breakers_load_form_settings_read on public.ground_breakers_load_form_settings
  for select to authenticated using ((select public.ground_breakers_staff_role()) is not null);

create function public.ground_breakers_save_load_form_settings(p_actor uuid, p_material boolean, p_pickup boolean,
  p_dropoff boolean, p_in_weight boolean, p_exit_weight boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if p_material is null or p_pickup is null or p_dropoff is null or p_in_weight is null or p_exit_weight is null then
    raise exception 'Invalid settings' using errcode = '22023';
  end if;
  perform 1 from public.ground_breakers_staff_access
  where user_id = p_actor and active and not must_change_password and role in ('owner', 'foreman', 'admin') for share;
  if not found then raise exception 'Access denied' using errcode = '42501'; end if;
  update public.ground_breakers_load_form_settings set material = p_material, pickup = p_pickup, dropoff = p_dropoff,
    in_weight = p_in_weight, exit_weight = p_exit_weight, updated_at = now(), updated_by = p_actor
    where id;
end;
$$;
revoke all on function public.ground_breakers_save_load_form_settings(uuid, boolean, boolean, boolean, boolean, boolean)
  from public, anon, authenticated;
grant execute on function public.ground_breakers_save_load_form_settings(uuid, boolean, boolean, boolean, boolean, boolean)
  to service_role;

-- Material is optional now; only check it when one is given.
create or replace function public.ground_breakers_guard_load_targets()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.ground_breakers_properties
    where id = new.property_id and status = 'Active' and archived_at is null for share;
  if not found then raise exception 'Destination unavailable' using errcode = 'P0002'; end if;
  if new.material_id is not null then
    perform 1 from public.ground_breakers_materials
      where id = new.material_id and archived_at is null for share;
    if not found then raise exception 'Material unavailable' using errcode = 'P0002'; end if;
  end if;
  return new;
end;
$$;

drop function public.ground_breakers_submit_load(uuid, uuid, uuid, date, timestamp, timestamp);
create function public.ground_breakers_submit_load(p_id uuid, p_property uuid, p_material uuid, p_load_date date,
  p_pickup timestamp, p_dropoff timestamp, p_in_weight integer, p_exit_weight integer)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare caller uuid := (select auth.uid()); assignment record; destination record; prior record; form record;
  material_name text;
begin
  if (select public.ground_breakers_staff_role()) is null
     or (select public.ground_breakers_staff_role()) not in ('truck_driver', 'operator', 'laborer') then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  perform 1 from public.ground_breakers_staff_access
  where user_id = caller and active and not must_change_password and role in ('truck_driver', 'operator', 'laborer') for share;
  if not found then raise exception 'Access denied' using errcode = '42501'; end if;

  select * into form from public.ground_breakers_load_form_settings where id for share;
  -- Hidden fields are stored empty; checked fields are required.
  if not form.material then p_material := null; end if;
  if not form.pickup then p_pickup := null; end if;
  if not form.dropoff then p_dropoff := null; end if;
  if not form.in_weight then p_in_weight := null; end if;
  if not form.exit_weight then p_exit_weight := null; end if;
  if p_id is null or p_property is null or p_load_date is null
     or (form.material and p_material is null) or (form.pickup and p_pickup is null)
     or (form.dropoff and p_dropoff is null) or (form.in_weight and p_in_weight is null)
     or (form.exit_weight and p_exit_weight is null) then
    raise exception 'Incomplete load' using errcode = '22023';
  end if;
  if p_in_weight not between 0 and 999999 or p_exit_weight not between 0 and 999999 then
    raise exception 'Weight out of range' using errcode = '22023';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id::text, 0));
  if exists (select 1 from public.ground_breakers_deleted_load_ids where id = p_id) then
    raise exception 'Load identifier already used' using errcode = '23505';
  end if;
  select * into prior from public.ground_breakers_loads where id = p_id;
  if found then
    if prior.driver_id = caller and prior.property_id = p_property and prior.material_id is not distinct from p_material
       and prior.load_date = p_load_date and prior.pickup_local is not distinct from p_pickup
       and prior.dropoff_local is not distinct from p_dropoff and prior.in_weight is not distinct from p_in_weight
       and prior.exit_weight is not distinct from p_exit_weight then
      return p_id;
    end if;
    raise exception 'Load identifier already used' using errcode = '23505';
  end if;
  select driver_name, truck into assignment from public.ground_breakers_driver_assignments
  where user_id = caller for share;
  if not found then raise exception 'Driver assignment missing' using errcode = 'P0002'; end if;
  select property.id, pid.pid into destination
  from public.ground_breakers_properties property join public.ground_breakers_pids pid on pid.id = property.pid_id
  where property.id = p_property and property.status = 'Active' for share of property, pid;
  if not found then raise exception 'Destination unavailable' using errcode = 'P0002'; end if;
  if p_material is not null then
    select name into material_name from public.ground_breakers_materials where id = p_material for share;
    if not found then raise exception 'Material unavailable' using errcode = 'P0002'; end if;
  end if;
  insert into public.ground_breakers_loads(id, driver_id, driver_name, truck, property_id, pid,
    material_id, material, load_date, pickup_local, dropoff_local, in_weight, exit_weight)
  values (p_id, caller, assignment.driver_name, assignment.truck, destination.id, destination.pid,
    p_material, material_name, p_load_date, p_pickup, p_dropoff, p_in_weight, p_exit_weight)
  on conflict (id) do nothing;
  if not found then raise exception 'Load identifier already used' using errcode = '23505'; end if;
  return p_id;
end;
$$;
revoke all on function public.ground_breakers_submit_load(uuid, uuid, uuid, date, timestamp, timestamp, integer, integer)
  from public, anon;
grant execute on function public.ground_breakers_submit_load(uuid, uuid, uuid, date, timestamp, timestamp, integer, integer)
  to authenticated;

create or replace function public.ground_breakers_report_loads(p_load_date date default null)
returns jsonb language plpgsql stable set search_path = ''
as $$
declare result jsonb;
begin
  if (select public.ground_breakers_staff_role()) not in ('owner', 'foreman', 'admin')
     or (select public.ground_breakers_staff_role()) is null then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(to_jsonb(snapshot) order by snapshot.submitted_at, snapshot.id), '[]'::jsonb)
  into result from (
    select id, driver_id, driver_name, truck, property_id, pid, material_id, material,
      load_date, pickup_local, dropoff_local, in_weight, exit_weight, amount_hauled, submitted_at
    from public.ground_breakers_loads
    where p_load_date is null or load_date = p_load_date
    order by submitted_at, id limit 10001
  ) snapshot;
  if jsonb_array_length(result) > 10000 then
    raise exception 'Report exceeds row limit' using errcode = '54000';
  end if;
  return result;
end;
$$;

commit;
