-- Run only in the Dirtworks project, after dirtworks_crew_resources.sql and dirtworks_properties.sql.
begin;

create table if not exists public.dirtworks_crew_accounts (
  crew_id uuid primary key references public.dirtworks_crew(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade
);
alter table public.dirtworks_crew_accounts enable row level security;
revoke all on public.dirtworks_crew_accounts from public, anon, authenticated;
grant select on public.dirtworks_crew_accounts to authenticated;
drop policy if exists dirtworks_crew_accounts_read on public.dirtworks_crew_accounts;
create policy dirtworks_crew_accounts_read on public.dirtworks_crew_accounts for select to authenticated
  using (user_id = (select auth.uid()) or (
    exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid()))
    and exists (select 1 from public.dirtworks_property_admins where user_id = (select auth.uid()))
  ));

create or replace function public.dirtworks_link_crew_account(p_crew_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid()))
    or not exists (select 1 from public.dirtworks_property_admins where user_id = (select auth.uid())) then
    raise exception 'Dirtworks admin access is required' using errcode = '42501';
  end if;
  if not exists (select 1 from public.dirtworks_crew where id = p_crew_id) then
    raise exception 'Crew profile not found' using errcode = 'P0002';
  end if;
  if p_user_id is null then
    delete from public.dirtworks_crew_accounts where crew_id = p_crew_id;
  else
    insert into public.dirtworks_crew_accounts (crew_id, user_id) values (p_crew_id, p_user_id)
      on conflict (crew_id) do update set user_id = excluded.user_id;
  end if;
end;
$$;
revoke all on function public.dirtworks_link_crew_account(uuid, uuid) from public, anon, authenticated;
grant execute on function public.dirtworks_link_crew_account(uuid, uuid) to authenticated;

create or replace function public.dirtworks_current_crew()
returns table (crew_id uuid, first_name text, last_name text)
language sql stable security definer set search_path = '' as $$
  select c.id, c.first_name, c.last_name from public.dirtworks_crew c
    join public.dirtworks_crew_accounts a on a.crew_id = c.id
    where a.user_id = (select auth.uid());
$$;
revoke all on function public.dirtworks_current_crew() from public, anon, authenticated;
grant execute on function public.dirtworks_current_crew() to authenticated;

create table if not exists public.dirtworks_crew_logs (
  id uuid primary key default gen_random_uuid(),
  crew_id uuid not null references public.dirtworks_crew(id),
  user_id uuid not null references auth.users(id),
  kind text not null check (kind in ('Log Load', 'Operator')),
  details text not null check (length(btrim(details)) between 1 and 2000),
  created_at timestamptz not null default now()
);
alter table public.dirtworks_crew_logs enable row level security;
revoke all on public.dirtworks_crew_logs from public, anon, authenticated;
grant select on public.dirtworks_crew_logs to authenticated;
drop policy if exists dirtworks_crew_logs_read on public.dirtworks_crew_logs;
create policy dirtworks_crew_logs_read on public.dirtworks_crew_logs for select to authenticated
  using (
    (user_id = (select auth.uid()) and exists (
      select 1 from public.dirtworks_crew_accounts a
      where a.user_id = (select auth.uid()) and a.crew_id = dirtworks_crew_logs.crew_id
    )) or (
      exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid()))
      and exists (select 1 from public.dirtworks_property_admins where user_id = (select auth.uid()))
    )
  );

create or replace function public.dirtworks_add_crew_log(p_kind text, p_details text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_crew uuid; v_id uuid; v_details text := regexp_replace(p_details, E'^\\s+|\\s+$', '', 'g');
begin
  select crew_id into v_crew from public.dirtworks_crew_accounts where user_id = (select auth.uid());
  if v_crew is null then raise exception 'A linked crew account is required' using errcode = '42501'; end if;
  if p_kind not in ('Log Load', 'Operator') or p_kind is null
    or v_details is null or length(v_details) not between 1 and 2000 then
    raise exception 'Enter valid log details' using errcode = '22023';
  end if;
  insert into public.dirtworks_crew_logs (crew_id, user_id, kind, details)
    values (v_crew, (select auth.uid()), p_kind, v_details) returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.dirtworks_add_crew_log(text, text) from public, anon, authenticated;
grant execute on function public.dirtworks_add_crew_log(text, text) to authenticated;

commit;
