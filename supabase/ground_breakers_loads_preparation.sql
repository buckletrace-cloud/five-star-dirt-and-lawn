-- REVIEW ONLY: unapplied draft. Depends on the Ground Breakers staff/materials and properties drafts.
-- Local timestamps are stored without timezone conversion pending an approved operating timezone.
begin;

create table public.ground_breakers_driver_assignments (
  user_id uuid primary key references public.ground_breakers_staff_access(user_id),
  driver_name text not null check (length(btrim(driver_name)) > 0 and length(driver_name) <= 200),
  truck text not null check (length(btrim(truck)) > 0 and length(truck) <= 100)
);
create table public.ground_breakers_loads (
  id uuid primary key,
  driver_id uuid not null references public.ground_breakers_staff_access(user_id),
  driver_name text not null,
  truck text not null,
  property_id uuid not null references public.ground_breakers_properties(id),
  pid text collate "C" not null,
  material_id uuid not null references public.ground_breakers_materials(id),
  material text not null,
  load_date date not null check (load_date between date '0001-01-01' and date '9999-12-31'),
  pickup_local timestamp not null check (pickup_local between timestamp '0001-01-01' and timestamp '9999-12-31 23:59:59.999999'),
  dropoff_local timestamp not null check (dropoff_local between timestamp '0001-01-01' and timestamp '9999-12-31 23:59:59.999999'),
  submitted_at timestamptz not null default now()
);
-- Retain deleted IDs so a delayed retry cannot recreate a deleted load.
create table public.ground_breakers_deleted_load_ids (id uuid primary key, driver_id uuid not null);
alter table public.ground_breakers_deleted_load_ids enable row level security;
revoke all on public.ground_breakers_deleted_load_ids from public, anon, authenticated;
create function public.ground_breakers_load_was_deleted(p_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select (select public.ground_breakers_staff_role()) in ('truck_driver', 'operator', 'laborer')
    and exists (select 1 from public.ground_breakers_deleted_load_ids
      where id = p_id and driver_id = (select auth.uid()));
$$;
revoke all on function public.ground_breakers_load_was_deleted(uuid) from public, anon;
grant execute on function public.ground_breakers_load_was_deleted(uuid) to authenticated;
alter table public.ground_breakers_driver_assignments enable row level security;
alter table public.ground_breakers_loads enable row level security;
revoke all on public.ground_breakers_driver_assignments, public.ground_breakers_loads from public, anon, authenticated;
grant select on public.ground_breakers_driver_assignments, public.ground_breakers_loads to authenticated;
create policy ground_breakers_assignments_read on public.ground_breakers_driver_assignments
  for select to authenticated using (
    (select public.ground_breakers_staff_role()) in ('owner', 'foreman', 'admin')
    or ((select public.ground_breakers_staff_role()) in ('truck_driver', 'operator', 'laborer') and user_id = (select auth.uid()))
  );
create policy ground_breakers_loads_read on public.ground_breakers_loads
  for select to authenticated using (
    (select public.ground_breakers_staff_role()) in ('owner', 'foreman', 'admin')
    or ((select public.ground_breakers_staff_role()) in ('truck_driver', 'operator', 'laborer') and driver_id = (select auth.uid()))
  );
create index ground_breakers_loads_driver_submitted on public.ground_breakers_loads (driver_id, submitted_at, id);

create function public.ground_breakers_today_loads(p_timezone text)
returns setof public.ground_breakers_loads
language plpgsql stable security invoker set search_path = ''
as $$
declare local_midnight timestamp; start_at timestamptz; end_at timestamptz;
begin
  if (select public.ground_breakers_staff_role()) is null
     or (select public.ground_breakers_staff_role()) not in ('truck_driver', 'operator', 'laborer') then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  if not exists (select 1 from pg_catalog.pg_timezone_names where name = p_timezone) then
    raise exception 'Operating timezone unavailable' using errcode = '22023';
  end if;
  local_midnight := date_trunc('day', now() at time zone p_timezone);
  start_at := local_midnight at time zone p_timezone;
  end_at := (local_midnight + interval '1 day') at time zone p_timezone;
  return query select l.* from public.ground_breakers_loads l
    where l.driver_id = (select auth.uid()) and l.submitted_at >= start_at and l.submitted_at < end_at;
end;
$$;
revoke all on function public.ground_breakers_today_loads(text) from public, anon;
grant execute on function public.ground_breakers_today_loads(text) to authenticated;

create function public.ground_breakers_report_loads(p_load_date date default null)
returns jsonb language plpgsql stable security invoker set search_path = ''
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
      load_date, pickup_local, dropoff_local, submitted_at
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
revoke all on function public.ground_breakers_report_loads(date) from public, anon;
grant execute on function public.ground_breakers_report_loads(date) to authenticated;

-- A trusted provisioning process must manage driver assignments; no client may modify them.
create function public.ground_breakers_submit_load(p_id uuid, p_property uuid, p_material uuid,
  p_load_date date, p_pickup timestamp, p_dropoff timestamp)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare caller uuid := (select auth.uid()); assignment record; destination record; choice record; prior record;
begin
  if (select public.ground_breakers_staff_role()) is null
     or (select public.ground_breakers_staff_role()) not in ('truck_driver', 'operator', 'laborer') then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  perform 1 from public.ground_breakers_staff_access
  where user_id = caller and active and not must_change_password and role in ('truck_driver', 'operator', 'laborer') for share;
  if not found then raise exception 'Access denied' using errcode = '42501'; end if;
  if p_id is null or p_property is null or p_material is null or
     p_load_date is null or p_pickup is null or p_dropoff is null then
    raise exception 'Incomplete load' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id::text, 0));
  if exists (select 1 from public.ground_breakers_deleted_load_ids where id = p_id) then
    raise exception 'Load identifier already used' using errcode = '23505';
  end if;
  select * into prior from public.ground_breakers_loads where id = p_id;
  if found then
    if prior.driver_id = caller and prior.property_id = p_property and prior.material_id = p_material
       and prior.load_date = p_load_date and prior.pickup_local = p_pickup and prior.dropoff_local = p_dropoff then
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
  select id, name into choice from public.ground_breakers_materials where id = p_material for share;
  if not found then raise exception 'Material unavailable' using errcode = 'P0002'; end if;
  insert into public.ground_breakers_loads(id, driver_id, driver_name, truck, property_id, pid,
    material_id, material, load_date, pickup_local, dropoff_local)
  values (p_id, caller, assignment.driver_name, assignment.truck, destination.id, destination.pid,
    choice.id, choice.name, p_load_date, p_pickup, p_dropoff)
  on conflict (id) do nothing;
  if not found then
    select * into prior from public.ground_breakers_loads where id = p_id;
    if prior.driver_id = caller and prior.property_id = p_property and prior.material_id = p_material
       and prior.load_date = p_load_date and prior.pickup_local = p_pickup and prior.dropoff_local = p_dropoff then
      return p_id;
    end if;
    raise exception 'Load identifier already used' using errcode = '23505';
  end if;
  return p_id;
end;
$$;
revoke all on function public.ground_breakers_submit_load(uuid, uuid, uuid, date, timestamp, timestamp) from public, anon;
grant execute on function public.ground_breakers_submit_load(uuid, uuid, uuid, date, timestamp, timestamp) to authenticated;

commit;
