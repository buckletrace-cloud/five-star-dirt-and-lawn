-- REVIEW ONLY: unapplied draft. Provision only explicitly verified Ground Breakers identities.
begin;

create table public.ground_breakers_staff_access (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'foreman', 'admin', 'truck_driver', 'operator', 'laborer')),
  active boolean not null default false,
  must_change_password boolean not null default true,
  -- Prevent old JWTs from regaining access after PIN reset or reactivation.
  token_valid_after timestamptz not null default 'epoch'
);
alter table public.ground_breakers_staff_access enable row level security;
revoke all on public.ground_breakers_staff_access from public, anon, authenticated;

create function public.ground_breakers_staff_role()
returns text language sql stable security definer set search_path = ''
as $$
  select role from public.ground_breakers_staff_access
  where user_id = (select auth.uid()) and active and not must_change_password
    and coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb->>'iat', '0')::bigint
      >= ceil(extract(epoch from token_valid_after))::bigint;
$$;
revoke all on function public.ground_breakers_staff_role() from public, anon;
grant execute on function public.ground_breakers_staff_role() to authenticated;

create function public.ground_breakers_valid_material_name(value text)
returns boolean language sql immutable strict set search_path = ''
as $$
  select value = btrim(value, U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF')
    and value !~ U&'[\0001-\001F\007F]'
    and coalesce((select sum(case when ascii(ch) > 65535 then 2 else 1 end)
                  from regexp_split_to_table(value, '') as chars(ch)), 0) between 1 and 100;
$$;
revoke all on function public.ground_breakers_valid_material_name(text) from public, anon;
grant execute on function public.ground_breakers_valid_material_name(text) to authenticated;

create table public.ground_breakers_materials (
  id uuid primary key default gen_random_uuid(),
  name text not null check (public.ground_breakers_valid_material_name(name)),
  name_key text collate "C" not null unique check (octet_length(name_key) between 1 and 1200),
  created_at timestamptz not null default now()
);
alter table public.ground_breakers_materials enable row level security;
revoke all on public.ground_breakers_materials from public, anon, authenticated;
grant select on public.ground_breakers_materials to authenticated;
create policy ground_breakers_materials_read on public.ground_breakers_materials
  for select to authenticated using (
    (select public.ground_breakers_staff_role()) in ('owner', 'foreman', 'admin', 'truck_driver', 'operator', 'laborer')
  );

-- Only the trusted service computes NFC and JavaScript lowercase for name_key.
create function public.ground_breakers_save_material(p_user uuid, p_name text, p_key text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare saved uuid;
begin
  perform 1 from public.ground_breakers_staff_access
  where user_id = p_user and active and not must_change_password and role in ('owner', 'foreman') for share;
  if not found then raise exception 'Access denied' using errcode = '42501'; end if;
  insert into public.ground_breakers_materials(name, name_key) values (p_name, p_key) returning id into saved;
  return saved;
end;
$$;
revoke all on function public.ground_breakers_save_material(uuid, text, text) from public, anon, authenticated;
grant execute on function public.ground_breakers_save_material(uuid, text, text) to service_role;

commit;
