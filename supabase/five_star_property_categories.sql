-- Apply after five_star_property_pids.sql and five_star_load_details.sql in the Five Star project.
begin;

alter table public.five_star_lawn_properties add column if not exists property_type text
  check (property_type in ('Lawn Care', 'Haul'));
grant update (property_type) on public.five_star_lawn_properties to authenticated;

create or replace function public.five_star_load_property_choices()
returns table (id uuid, pid integer, address text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (
    exists (select 1 from public.five_star_admins where user_id = (select auth.uid()))
    or 'Load Log' = any(public.five_star_my_sections())
  ) then
    raise exception 'Load Log access is required' using errcode = '42501';
  end if;
  return query select p.id, p.pid, p.address from public.five_star_lawn_properties p
    where p.property_type = 'Haul' order by p.pid, p.id;
end;
$$;
revoke all on function public.five_star_load_property_choices() from public, anon, authenticated;
grant execute on function public.five_star_load_property_choices() to authenticated;

create or replace function public.five_star_haul_property_choices()
returns table (id uuid, pid integer, address text)
language sql stable set search_path = '' as $$
  select * from public.five_star_load_property_choices();
$$;
revoke all on function public.five_star_haul_property_choices() from public, anon, authenticated;
grant execute on function public.five_star_haul_property_choices() to authenticated;

create or replace function public.five_star_require_haul_destinations()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform 1 from public.five_star_lawn_properties p
    where p.id = new.pickup_property_id and p.property_type = 'Haul' for share;
  if not found then
    raise exception 'Pickup and drop-off must be Haul properties. Refresh destinations.';
  end if;
  perform 1 from public.five_star_lawn_properties p
    where p.id = new.property_id and p.property_type = 'Haul' for share;
  if not found then
    raise exception 'Pickup and drop-off must be Haul properties. Refresh destinations.';
  end if;
  return new;
end;
$$;
revoke all on function public.five_star_require_haul_destinations() from public, anon, authenticated;
drop trigger if exists five_star_require_haul_destinations on public.five_star_loads;
create trigger five_star_require_haul_destinations
  before insert or update of pickup_property_id, property_id on public.five_star_loads
  for each row execute function public.five_star_require_haul_destinations();

commit;
