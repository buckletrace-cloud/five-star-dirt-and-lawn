-- Apply in Dirtworks after the existing crew PIN sign-in migrations.
begin;

create table if not exists public.bbb_owner_accounts (
  owner_user_id uuid primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade
);
alter table public.bbb_owner_accounts enable row level security;
revoke all on public.bbb_owner_accounts from public, anon, authenticated;
grant select on public.bbb_owner_accounts to service_role;

create or replace function public.dirtworks_protect_owner_account()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.bbb_owner_accounts where user_id = new.user_id) then
    raise exception 'BBB owner accounts cannot be linked to crew PIN accounts';
  end if;
  return new;
end;
$$;
revoke all on function public.dirtworks_protect_owner_account() from public, anon, authenticated;
drop trigger if exists dirtworks_protect_owner_account on public.dirtworks_crew_accounts;
create trigger dirtworks_protect_owner_account before insert or update of user_id
  on public.dirtworks_crew_accounts for each row execute function public.dirtworks_protect_owner_account();

create table if not exists public.bbb_owner_access_log (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null,
  accessed_at timestamptz not null default now()
);
alter table public.bbb_owner_access_log enable row level security;
revoke all on public.bbb_owner_access_log from public, anon, authenticated;
grant insert on public.bbb_owner_access_log to service_role;

alter table public.dirtworks_crew drop constraint if exists dirtworks_crew_category_check;
alter table public.dirtworks_crew add constraint dirtworks_crew_category_check
  check (category in ('Foreman', 'Operator', 'Truck Driver'));

create table if not exists public.dirtworks_foreman_grants (
  crew_id uuid primary key,
  user_id uuid not null unique,
  added_foreman boolean not null,
  added_admin boolean not null
);
alter table public.dirtworks_foreman_grants enable row level security;
revoke all on public.dirtworks_foreman_grants from public, anon, authenticated;

create or replace function public.dirtworks_sync_foreman(profile uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare desired_user uuid; existing public.dirtworks_foreman_grants; added_foreman boolean; added_admin boolean;
begin
  perform 1 from public.dirtworks_crew where id = profile for update;
  select a.user_id into desired_user from public.dirtworks_crew_accounts a
    join public.dirtworks_crew c on c.id = a.crew_id
    where c.id = profile and c.category = 'Foreman';
  select * into existing from public.dirtworks_foreman_grants where crew_id = profile for update;
  if existing.user_id is not null and existing.user_id is distinct from desired_user then
    if not exists (select 1 from public.bbb_owner_accounts where user_id = existing.user_id) then
      if existing.added_foreman then delete from public.dirtworks_foremen where user_id = existing.user_id; end if;
      if existing.added_admin then delete from public.dirtworks_property_admins where user_id = existing.user_id; end if;
    end if;
    delete from public.dirtworks_foreman_grants where crew_id = profile;
  end if;
  if desired_user is not null and existing.user_id is distinct from desired_user then
    if exists (select 1 from public.bbb_owner_accounts where user_id = desired_user) then
      raise exception 'BBB owner accounts cannot be linked to crew PIN accounts';
    end if;
    insert into public.dirtworks_foremen (user_id) values (desired_user) on conflict do nothing;
    added_foreman := found;
    insert into public.dirtworks_property_admins (user_id) values (desired_user) on conflict do nothing;
    added_admin := found;
    insert into public.dirtworks_foreman_grants (crew_id, user_id, added_foreman, added_admin)
      values (profile, desired_user, added_foreman, added_admin);
  end if;
end;
$$;
revoke all on function public.dirtworks_sync_foreman(uuid) from public, anon, authenticated;

create or replace function public.dirtworks_foreman_changed()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'dirtworks_crew' then
    perform public.dirtworks_sync_foreman(case when tg_op = 'DELETE' then old.id else new.id end);
  else
    if tg_op <> 'INSERT' then perform public.dirtworks_sync_foreman(old.crew_id); end if;
    if tg_op <> 'DELETE' then perform public.dirtworks_sync_foreman(new.crew_id); end if;
  end if;
  return null;
end;
$$;
revoke all on function public.dirtworks_foreman_changed() from public, anon, authenticated;
drop trigger if exists dirtworks_crew_foreman_changed on public.dirtworks_crew;
create trigger dirtworks_crew_foreman_changed after insert or update of category or delete
  on public.dirtworks_crew for each row execute function public.dirtworks_foreman_changed();
drop trigger if exists dirtworks_account_foreman_changed on public.dirtworks_crew_accounts;
create trigger dirtworks_account_foreman_changed after insert or update or delete
  on public.dirtworks_crew_accounts for each row execute function public.dirtworks_foreman_changed();

create or replace function public.dirtworks_save_crew_credentials(
  p_crew_id uuid, p_user_id uuid, p_username text, p_salt text, p_hash text
) returns void language plpgsql security definer set search_path = '' as $$
declare linked_user uuid; crew_category text;
begin
  select category into crew_category from public.dirtworks_crew where id = p_crew_id for update;
  if not found then raise exception 'Crew profile not found'; end if;
  select user_id into linked_user from public.dirtworks_crew_accounts where crew_id = p_crew_id for update;
  if linked_user is not null and linked_user <> p_user_id then raise exception 'Crew account changed while saving'; end if;
  if exists (select 1 from public.bbb_owner_accounts where user_id = p_user_id)
    or (crew_category <> 'Foreman' and (
      exists (select 1 from public.dirtworks_foremen where user_id = p_user_id)
      or exists (select 1 from public.dirtworks_property_admins where user_id = p_user_id)
    )) then raise exception 'This privileged account cannot use crew PIN sign-in'; end if;
  insert into public.dirtworks_crew_accounts (crew_id, user_id)
    values (p_crew_id, p_user_id) on conflict (crew_id) do nothing;
  insert into public.dirtworks_crew_credentials (crew_id, username, pin_salt, pin_hash)
    values (p_crew_id, p_username, p_salt, p_hash)
    on conflict (crew_id) do update set username = excluded.username,
      pin_salt = excluded.pin_salt, pin_hash = excluded.pin_hash;
end;
$$;
revoke all on function public.dirtworks_save_crew_credentials(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.dirtworks_save_crew_credentials(uuid, uuid, text, text, text) to service_role;

do $$ declare profile uuid;
begin
  for profile in select id from public.dirtworks_crew loop perform public.dirtworks_sync_foreman(profile); end loop;
end; $$;

commit;
