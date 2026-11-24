-- Five Star Load History: Admin-only list of detailed loads for a date range, including crew_id
-- so the app can group loads by driver even when two drivers share a name.
-- Loads are matched by pickup time, or by submitted time for older loads without a pickup time.
-- Run after five_star_loads.sql and five_star_load_details.sql.
begin;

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
    where coalesce(l.pickup_at, l.created_at) >= p_start and coalesce(l.pickup_at, l.created_at) < p_end;
end;
$$;
revoke all on function public.five_star_load_history(timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.five_star_load_history(timestamptz, timestamptz) to authenticated;

commit;
