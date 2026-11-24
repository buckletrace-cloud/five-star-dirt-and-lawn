-- Apply in the Five Star project after five_star_property_pids.sql and five_star_crew_auth.sql.
begin;

create table if not exists public.five_star_loads (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.five_star_crew(id),
  property_id uuid not null references public.five_star_lawn_properties(id),
  request_id text not null check (length(request_id) between 1 and 128),
  created_at timestamptz not null default now(),
  unique (crew_id, request_id)
);
alter table public.five_star_loads enable row level security;
revoke all on public.five_star_loads from public, anon, authenticated;

create or replace function public.five_star_add_load(p_property_id uuid, p_request_id text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_crew_id uuid;
  v_id uuid;
  v_property_id uuid;
begin
  if exists (
    select 1 from pg_catalog.pg_attribute
    where attrelid = 'public.five_star_loads'::pg_catalog.regclass
      and attname = 'pickup_property_id' and not attisdropped
  ) then
    raise exception 'Detailed load entry is required';
  end if;
  if not ('Load Log' = any(public.five_star_my_sections())) then
    raise exception 'Load Log access is required' using errcode = '42501';
  end if;
  select a.profile_id into v_crew_id
    from public.five_star_crew_accounts a where a.user_id = (select auth.uid());
  if v_crew_id is null then
    raise exception 'Crew sign-in is required' using errcode = '42501';
  end if;
  if p_request_id is null or length(p_request_id) not between 1 and 128 then
    raise exception 'Invalid load request';
  end if;
  insert into public.five_star_loads (crew_id, property_id, request_id)
    values (v_crew_id, p_property_id, p_request_id)
    on conflict (crew_id, request_id) do nothing;
  select l.id, l.property_id into v_id, v_property_id
    from public.five_star_loads l where l.crew_id = v_crew_id and l.request_id = p_request_id;
  if v_property_id is distinct from p_property_id then
    raise exception 'Load request already used for a different destination';
  end if;
  return v_id;
end;
$$;
revoke all on function public.five_star_add_load(uuid, text) from public, anon, authenticated;
grant execute on function public.five_star_add_load(uuid, text) to authenticated;

create or replace function public.five_star_list_loads()
returns table (id uuid, created_at timestamptz, first_name text, last_name text, pid integer, address text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.five_star_admins where user_id = (select auth.uid())) then
    raise exception 'Five Star Admin access is required' using errcode = '42501';
  end if;
  return query
    select l.id, l.created_at, c.first_name, c.last_name, p.pid, p.address
    from public.five_star_loads l
    join public.five_star_crew c on c.id = l.crew_id
    join public.five_star_lawn_properties p on p.id = l.property_id
    order by l.created_at desc, l.id desc;
end;
$$;
revoke all on function public.five_star_list_loads() from public, anon, authenticated;
grant execute on function public.five_star_list_loads() to authenticated;

commit;
