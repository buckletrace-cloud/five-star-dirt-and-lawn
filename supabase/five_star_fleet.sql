-- Apply in the Five Star project after five_star_load_details.sql.
begin;

create table if not exists public.five_star_trucks (
  id uuid primary key default gen_random_uuid(),
  truck_number text not null unique check (length(truck_number) between 1 and 60 and truck_number = btrim(truck_number)),
  dot_number text not null check (length(dot_number) between 1 and 60 and dot_number = btrim(dot_number)),
  created_at timestamptz not null default now()
);
create table if not exists public.five_star_equipment (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 100 and name = btrim(name)),
  equipment_number text not null default '' check (length(equipment_number) <= 60 and equipment_number = btrim(equipment_number)),
  created_at timestamptz not null default now()
);

alter table public.five_star_trucks enable row level security;
alter table public.five_star_equipment enable row level security;
revoke all on public.five_star_trucks, public.five_star_equipment from public, anon, authenticated;
grant select, insert, update on public.five_star_trucks, public.five_star_equipment to authenticated;

drop policy if exists five_star_trucks_admin on public.five_star_trucks;
create policy five_star_trucks_admin on public.five_star_trucks to authenticated
  using (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())))
  with check (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())));
drop policy if exists five_star_equipment_admin on public.five_star_equipment;
create policy five_star_equipment_admin on public.five_star_equipment to authenticated
  using (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())))
  with check (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())));

alter table public.five_star_loads
  add column if not exists truck_id uuid references public.five_star_trucks(id);

create or replace function public.five_star_load_truck_choices()
returns table (id uuid, truck_number text, dot_number text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not ('Load Log' = any(public.five_star_my_sections())) then
    raise exception 'Load Log access is required' using errcode = '42501';
  end if;
  return query select t.id, t.truck_number, t.dot_number
    from public.five_star_trucks t order by t.truck_number, t.id;
end;
$$;
revoke all on function public.five_star_load_truck_choices() from public, anon, authenticated;
grant execute on function public.five_star_load_truck_choices() to authenticated;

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
  select * into v_load from public.five_star_loads l where l.crew_id = v_crew_id and l.request_id = p_request_id;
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
    select * into v_load from public.five_star_loads l where l.crew_id = v_crew_id and l.request_id = p_request_id;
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
revoke all on function public.five_star_add_truck_load(uuid, timestamptz, uuid, timestamptz, text, text, uuid, text, text) from public, anon, authenticated;
grant execute on function public.five_star_add_truck_load(uuid, timestamptz, uuid, timestamptz, text, text, uuid, text, text) to authenticated;
revoke execute on function public.five_star_add_detailed_load(uuid, timestamptz, uuid, timestamptz, text, text) from authenticated;

commit;
