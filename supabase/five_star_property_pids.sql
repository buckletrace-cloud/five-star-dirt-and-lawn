-- Apply in the Five Star project after the Admin, lawn-care and crew-auth scripts.
begin;

lock table public.five_star_lawn_properties in share row exclusive mode;

alter table public.five_star_lawn_properties add column if not exists pid integer;
alter table public.five_star_lawn_properties add column if not exists property_type text
  check (property_type in ('Lawn Care', 'Haul'));
create unique index if not exists five_star_lawn_properties_pid_unique
  on public.five_star_lawn_properties (pid);

create or replace function public.five_star_assign_property_pid()
returns trigger language plpgsql security definer set search_path = '' as $$
declare candidate integer;
begin
  if tg_op = 'UPDATE' and old.pid is not null then
    if new.pid is distinct from old.pid then
      raise exception 'Property PID cannot be changed';
    end if;
    return new;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(735191, 1);
  for attempt in 1..100 loop
    candidate := 100000000 + pg_catalog.floor(pg_catalog.random() * 900000000)::integer;
    if not exists (select 1 from public.five_star_lawn_properties where pid = candidate) then
      new.pid := candidate;
      return new;
    end if;
  end loop;
  raise exception 'Could not allocate a unique property PID';
end;
$$;
revoke all on function public.five_star_assign_property_pid() from public, anon, authenticated;

do $$
begin
  if pg_catalog.to_regprocedure('public.five_star_validate_property_pid()') is null then
    execute 'drop trigger if exists five_star_assign_property_pid on public.five_star_lawn_properties';
    execute 'create trigger five_star_assign_property_pid before insert or update of pid on public.five_star_lawn_properties for each row execute function public.five_star_assign_property_pid()';
    update public.five_star_lawn_properties set pid = null where pid is null;
  end if;
end;
$$;
alter table public.five_star_lawn_properties alter column pid set not null;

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
  return query
    select p.id, p.pid, p.address from public.five_star_lawn_properties p
    where p.property_type = 'Haul'
    order by p.pid, p.id;
end;
$$;
revoke all on function public.five_star_load_property_choices() from public, anon, authenticated;
grant execute on function public.five_star_load_property_choices() to authenticated;

commit;
