-- Apply after five_star_property_pids.sql, five_star_crew_auth.sql and five_star_loads.sql.
begin;

alter table public.five_star_crew
  add column if not exists truck_number text not null default '',
  add column if not exists dot_number text not null default '';
grant update (truck_number, dot_number) on public.five_star_crew to authenticated;

alter table public.five_star_loads
  add column if not exists pickup_property_id uuid references public.five_star_lawn_properties(id),
  add column if not exists pickup_at timestamptz,
  add column if not exists dropoff_at timestamptz,
  add column if not exists resource text,
  add column if not exists truck_number text,
  add column if not exists dot_number text,
  add column if not exists pickup_pid_snapshot integer,
  add column if not exists dropoff_pid_snapshot integer;

create table if not exists public.five_star_load_resources (
  name text primary key check (length(name) between 1 and 100 and name = btrim(name))
);
alter table public.five_star_load_resources enable row level security;
revoke all on public.five_star_load_resources from public, anon, authenticated;

create or replace function public.five_star_load_resource_choices()
returns table (name text) language plpgsql stable security definer set search_path = '' as $$
begin
  if not ('Load Log' = any(public.five_star_my_sections())) then
    raise exception 'Load Log access is required' using errcode = '42501';
  end if;
  return query select r.name from public.five_star_load_resources r order by r.name;
end;
$$;
revoke all on function public.five_star_load_resource_choices() from public, anon, authenticated;
grant execute on function public.five_star_load_resource_choices() to authenticated;

-- Older destination-only submissions remain visible, but new submissions require details.
revoke execute on function public.five_star_add_load(uuid, text) from authenticated;

create or replace function public.five_star_load_driver()
returns table (first_name text, last_name text, truck_number text, dot_number text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not ('Load Log' = any(public.five_star_my_sections())) then
    raise exception 'Load Log access is required' using errcode = '42501';
  end if;
  return query select c.first_name, c.last_name, c.truck_number, c.dot_number
    from public.five_star_crew_accounts a join public.five_star_crew c on c.id = a.profile_id
    where a.user_id = (select auth.uid());
  if not found then raise exception 'Crew sign-in is required' using errcode = '42501'; end if;
end;
$$;
revoke all on function public.five_star_load_driver() from public, anon, authenticated;
grant execute on function public.five_star_load_driver() to authenticated;

create or replace function public.five_star_add_detailed_load(
  p_pickup_id uuid, p_pickup_at timestamptz, p_dropoff_id uuid,
  p_dropoff_at timestamptz, p_resource text, p_request_id text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_crew public.five_star_crew%rowtype; v_load public.five_star_loads%rowtype;
begin
  if pg_catalog.to_regclass('public.five_star_trucks') is not null then
    raise exception 'Select a truck using the updated load form';
  end if;
  if not ('Load Log' = any(public.five_star_my_sections())) then
    raise exception 'Load Log access is required' using errcode = '42501';
  end if;
  select c.* into v_crew from public.five_star_crew_accounts a
    join public.five_star_crew c on c.id = a.profile_id where a.user_id = (select auth.uid());
  if not found then raise exception 'Crew sign-in is required' using errcode = '42501'; end if;
  if p_pickup_id is null or p_dropoff_id is null or p_pickup_at is null or p_dropoff_at is null
      or p_dropoff_at < p_pickup_at or p_resource is null
      or p_request_id is null
      or length(p_request_id) not between 1 and 128 then
    raise exception 'Invalid load details';
  end if;
  select * into v_load from public.five_star_loads l where l.crew_id = v_crew.id and l.request_id = p_request_id;
  if found then
    if v_load.pickup_property_id is distinct from p_pickup_id or v_load.property_id is distinct from p_dropoff_id
      or v_load.pickup_at is distinct from p_pickup_at or v_load.dropoff_at is distinct from p_dropoff_at
      or v_load.resource is distinct from p_resource then
      raise exception 'Load request already used for different details';
    end if;
    return v_load.id;
  end if;
  if not exists (select 1 from public.five_star_load_resources r where r.name = p_resource) then
    raise exception 'Select an available Five Star resource';
  end if;
  if length(btrim(v_crew.truck_number)) = 0 or length(btrim(v_crew.dot_number)) = 0 then
    raise exception 'Truck and DOT numbers must be set on the crew profile';
  end if;
  insert into public.five_star_loads
    (crew_id, property_id, pickup_property_id, pickup_at, dropoff_at, resource, truck_number, dot_number, request_id)
    values (v_crew.id, p_dropoff_id, p_pickup_id, p_pickup_at, p_dropoff_at, p_resource,
      btrim(v_crew.truck_number), btrim(v_crew.dot_number), p_request_id)
    on conflict (crew_id, request_id) do nothing;
  select * into v_load from public.five_star_loads l where l.crew_id = v_crew.id and l.request_id = p_request_id;
  if v_load.pickup_property_id is distinct from p_pickup_id or v_load.property_id is distinct from p_dropoff_id
    or v_load.pickup_at is distinct from p_pickup_at or v_load.dropoff_at is distinct from p_dropoff_at
    or v_load.resource is distinct from p_resource then
    raise exception 'Load request already used for different details';
  end if;
  return v_load.id;
end;
$$;
revoke all on function public.five_star_add_detailed_load(uuid, timestamptz, uuid, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.five_star_add_detailed_load(uuid, timestamptz, uuid, timestamptz, text, text) to authenticated;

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
    where l.created_at >= p_start and l.created_at < p_end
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
    order by l.created_at desc, l.id desc;
end;
$$;
revoke all on function public.five_star_list_detailed_loads() from public, anon, authenticated;
grant execute on function public.five_star_list_detailed_loads() to authenticated;

commit;
