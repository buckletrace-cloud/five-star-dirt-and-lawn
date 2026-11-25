-- Apply in Five Star after the existing crew sign-in migrations.
begin;

create table if not exists public.bbb_owners (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.bbb_owners enable row level security;
revoke all on public.bbb_owners from public, anon, authenticated;
grant select on public.bbb_owners to authenticated, service_role;
drop policy if exists bbb_owner_read_own on public.bbb_owners;
create policy bbb_owner_read_own on public.bbb_owners
  for select to authenticated using (user_id = (select auth.uid()));

create table if not exists public.bbb_owner_accounts (
  owner_user_id uuid primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade
);
alter table public.bbb_owner_accounts enable row level security;
revoke all on public.bbb_owner_accounts from public, anon, authenticated;
grant select on public.bbb_owner_accounts to service_role;

create table if not exists public.bbb_owner_access_log (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  accessed_at timestamptz not null default now()
);
alter table public.bbb_owner_access_log enable row level security;
revoke all on public.bbb_owner_access_log from public, anon, authenticated;
grant insert on public.bbb_owner_access_log to service_role;

create or replace function public.five_star_protect_owner_account()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.bbb_owners where user_id = new.user_id) then
    raise exception 'BBB owner accounts cannot be linked to crew PIN accounts';
  end if;
  return new;
end;
$$;
revoke all on function public.five_star_protect_owner_account() from public, anon, authenticated;
drop trigger if exists five_star_protect_owner_account on public.five_star_crew_accounts;
create trigger five_star_protect_owner_account before insert or update of user_id
  on public.five_star_crew_accounts for each row execute function public.five_star_protect_owner_account();

-- Retain the original admin and permit separately authorized owner/foreman users.
do $$
begin
  if exists (
    select 1 from pg_constraint where conrelid = 'public.five_star_admins'::regclass
      and contype = 'p' and pg_get_constraintdef(oid) = 'PRIMARY KEY (singleton)'
  ) then
    alter table public.five_star_admins drop constraint five_star_admins_pkey;
    alter table public.five_star_admins add primary key (user_id);
  end if;
end;
$$;

alter table public.five_star_crew drop constraint if exists five_star_crew_position_check;
alter table public.five_star_crew add constraint five_star_crew_position_check
  check (position in ('Owner', 'Foreman', 'Lawn Care', 'SOD', 'Truck Driver'));

create table if not exists public.five_star_foreman_grants (
  profile_id uuid primary key,
  user_id uuid not null unique,
  added_admin boolean not null
);
alter table public.five_star_foreman_grants enable row level security;
revoke all on public.five_star_foreman_grants from public, anon, authenticated;

create or replace function public.five_star_protect_crew_permissions()
returns trigger language plpgsql set search_path = '' as $$
begin
  if not (new.allowed_sections <@ array['Crew', 'Lawn-Care', 'Load Log', 'Reports', 'Financials']::text[]) then
    raise exception 'Invalid Five Star section';
  end if;
  if current_user = 'authenticated' and not exists (
    select 1 from public.five_star_admins where user_id = (select auth.uid())
  ) then
    if (tg_op = 'INSERT' and (new.allowed_sections <> array['Lawn-Care']::text[]
        or new.admin_privileges_requested or new.position = 'Foreman'))
       or (tg_op = 'UPDATE' and (new.allowed_sections is distinct from old.allowed_sections
           or new.admin_privileges_requested is distinct from old.admin_privileges_requested
           or (new.position is distinct from old.position and
               (new.position = 'Foreman' or old.position = 'Foreman')))) then
      raise exception 'Only a Five Star manager can change crew access or assign foremen';
    end if;
  end if;
  return new;
end;
$$;

create or replace function public.five_star_sync_foreman(profile uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare desired_user uuid; existing public.five_star_foreman_grants; added boolean;
begin
  perform 1 from public.five_star_crew where id = profile for update;
  select a.user_id into desired_user from public.five_star_crew_accounts a
    join public.five_star_crew c on c.id = a.profile_id
    where c.id = profile and c.position = 'Foreman';
  select * into existing from public.five_star_foreman_grants where profile_id = profile for update;
  if existing.user_id is not null and existing.user_id is distinct from desired_user then
    if existing.added_admin then
      delete from public.five_star_admins where user_id = existing.user_id
        and not exists (select 1 from public.bbb_owners where user_id = existing.user_id);
    end if;
    delete from public.five_star_foreman_grants where profile_id = profile;
  end if;
  if desired_user is not null and existing.user_id is distinct from desired_user then
    if exists (select 1 from public.bbb_owners where user_id = desired_user) then
      raise exception 'BBB owner accounts cannot be linked to crew PIN accounts';
    end if;
    insert into public.five_star_admins (user_id) values (desired_user) on conflict (user_id) do nothing;
    added := found;
    insert into public.five_star_foreman_grants (profile_id, user_id, added_admin)
      values (profile, desired_user, added);
  end if;
end;
$$;
revoke all on function public.five_star_sync_foreman(uuid) from public, anon, authenticated;

create or replace function public.five_star_foreman_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'five_star_crew' then
    perform public.five_star_sync_foreman(case when tg_op = 'DELETE' then old.id else new.id end);
  else
    if tg_op <> 'INSERT' then perform public.five_star_sync_foreman(old.profile_id); end if;
    if tg_op <> 'DELETE' then perform public.five_star_sync_foreman(new.profile_id); end if;
  end if;
  return null;
end;
$$;
revoke all on function public.five_star_foreman_changed() from public, anon, authenticated;
drop trigger if exists five_star_crew_foreman_changed on public.five_star_crew;
create trigger five_star_crew_foreman_changed after insert or update of position or delete
  on public.five_star_crew for each row execute function public.five_star_foreman_changed();
drop trigger if exists five_star_account_foreman_changed on public.five_star_crew_accounts;
create trigger five_star_account_foreman_changed after insert or update or delete
  on public.five_star_crew_accounts for each row execute function public.five_star_foreman_changed();

do $$ declare profile uuid;
begin
  for profile in select id from public.five_star_crew loop perform public.five_star_sync_foreman(profile); end loop;
end; $$;

commit;
