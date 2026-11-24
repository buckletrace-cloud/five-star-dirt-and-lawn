-- Apply after five_star_property_pids.sql and five_star_load_details.sql in the Five Star project.
begin;

lock table public.five_star_lawn_properties in share row exclusive mode;
lock table public.five_star_loads in share row exclusive mode;

alter table public.five_star_loads
  add column if not exists pickup_pid_snapshot integer,
  add column if not exists dropoff_pid_snapshot integer;

update public.five_star_loads l set pickup_pid_snapshot = p.pid
  from public.five_star_lawn_properties p
  where l.pickup_property_id = p.id and l.pickup_pid_snapshot is null;
update public.five_star_loads l set dropoff_pid_snapshot = p.pid
  from public.five_star_lawn_properties p
  where l.property_id = p.id and l.dropoff_pid_snapshot is null;

create or replace function public.five_star_validate_property_pid()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and new.pid is not distinct from old.pid then return new; end if;
  if new.pid is null or new.pid < 0 or new.pid > 999999 then
    raise exception 'PID must be a six-digit number';
  end if;
  return new;
end;
$$;
revoke all on function public.five_star_validate_property_pid() from public, anon, authenticated;
drop trigger if exists five_star_assign_property_pid on public.five_star_lawn_properties;
create trigger five_star_assign_property_pid before insert or update of pid
  on public.five_star_lawn_properties for each row execute function public.five_star_validate_property_pid();
grant update (pid) on public.five_star_lawn_properties to authenticated;

create or replace function public.five_star_editable_pid_ready()
returns boolean language sql stable set search_path = '' as $$ select true; $$;
revoke all on function public.five_star_editable_pid_ready() from public, anon, authenticated;
grant execute on function public.five_star_editable_pid_ready() to authenticated;

create or replace function public.five_star_snapshot_load_pids()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  select p.pid into new.pickup_pid_snapshot from public.five_star_lawn_properties p
    where p.id = new.pickup_property_id for share;
  select p.pid into new.dropoff_pid_snapshot from public.five_star_lawn_properties p
    where p.id = new.property_id for share;
  return new;
end;
$$;
revoke all on function public.five_star_snapshot_load_pids() from public, anon, authenticated;
drop trigger if exists five_star_snapshot_load_pids on public.five_star_loads;
create trigger five_star_snapshot_load_pids before insert on public.five_star_loads
  for each row execute function public.five_star_snapshot_load_pids();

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
