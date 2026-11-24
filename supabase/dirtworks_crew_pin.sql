-- Run only in Dirtworks, after dirtworks_crew_login.sql.
begin;

grant select on public.dirtworks_foremen, public.dirtworks_property_admins,
  public.dirtworks_crew, public.dirtworks_crew_accounts to service_role;

create table if not exists public.dirtworks_crew_credentials (
  crew_id uuid primary key references public.dirtworks_crew_accounts(crew_id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9._-]{3,32}$'),
  pin_salt text not null,
  pin_hash text not null
);
alter table public.dirtworks_crew_credentials enable row level security;
revoke all on public.dirtworks_crew_credentials from public, anon, authenticated;
grant select, insert, update, delete on public.dirtworks_crew_credentials to service_role;

create or replace function public.dirtworks_clear_changed_crew_credentials()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.user_id is distinct from old.user_id then
    delete from public.dirtworks_crew_credentials where crew_id = old.crew_id;
  end if;
  return new;
end;
$$;
revoke all on function public.dirtworks_clear_changed_crew_credentials() from public, anon, authenticated;
drop trigger if exists dirtworks_clear_changed_crew_credentials on public.dirtworks_crew_accounts;
create trigger dirtworks_clear_changed_crew_credentials
  before update of user_id on public.dirtworks_crew_accounts
  for each row execute function public.dirtworks_clear_changed_crew_credentials();

create or replace function public.dirtworks_save_crew_credentials(
  p_crew_id uuid, p_user_id uuid, p_username text, p_salt text, p_hash text
) returns void language plpgsql security definer set search_path = '' as $$
declare linked_user uuid;
begin
  perform 1 from public.dirtworks_crew where id = p_crew_id for update;
  if not found then raise exception 'Crew profile not found'; end if;
  select user_id into linked_user from public.dirtworks_crew_accounts where crew_id = p_crew_id for update;
  if linked_user is not null and linked_user <> p_user_id then
    raise exception 'Crew account changed while saving';
  end if;
  if exists (select 1 from public.dirtworks_foremen where user_id = p_user_id)
     or exists (select 1 from public.dirtworks_property_admins where user_id = p_user_id) then
    raise exception 'Privileged accounts cannot use crew PIN sign-in';
  end if;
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

create table if not exists public.dirtworks_crew_login_limits (
  limit_key text primary key,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0
);
alter table public.dirtworks_crew_login_limits enable row level security;
revoke all on public.dirtworks_crew_login_limits from public, anon, authenticated;

create or replace function public.dirtworks_reserve_crew_login(username_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare global_count integer; user_count integer; key text;
begin
  if username_hash is null or username_hash !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'Invalid rate limit key';
  end if;
  key := 'user:' || username_hash;
  insert into public.dirtworks_crew_login_limits (limit_key) values ('global') on conflict do nothing;
  update public.dirtworks_crew_login_limits
    set attempts = case when window_started_at < now() - interval '15 minutes' then 1 else attempts + 1 end,
        window_started_at = case when window_started_at < now() - interval '15 minutes' then now() else window_started_at end
    where limit_key = 'global' returning attempts into global_count;
  if global_count > 100 then return false; end if;
  insert into public.dirtworks_crew_login_limits (limit_key) values (key) on conflict do nothing;
  update public.dirtworks_crew_login_limits
    set attempts = case when window_started_at < now() - interval '15 minutes' then 1 else attempts + 1 end,
        window_started_at = case when window_started_at < now() - interval '15 minutes' then now() else window_started_at end
    where limit_key = key returning attempts into user_count;
  return user_count <= 5;
end;
$$;
create or replace function public.dirtworks_clear_crew_login_attempts(username_hash text)
returns void language sql security definer set search_path = '' as $$
  delete from public.dirtworks_crew_login_limits where limit_key = 'user:' || username_hash;
$$;
revoke all on function public.dirtworks_reserve_crew_login(text) from public, anon, authenticated;
revoke all on function public.dirtworks_clear_crew_login_attempts(text) from public, anon, authenticated;
grant execute on function public.dirtworks_reserve_crew_login(text) to service_role;
grant execute on function public.dirtworks_clear_crew_login_attempts(text) to service_role;

commit;
