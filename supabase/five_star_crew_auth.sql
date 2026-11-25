-- Apply in the Five Star project after five_star_admin.sql, five_star_crew.sql,
-- and five_star_lawn_care.sql. Existing profiles and work are preserved.
begin;

grant select on public.five_star_admins, public.five_star_crew to service_role;

alter table public.five_star_crew add column if not exists login_username text;
alter table public.five_star_crew add column if not exists allowed_sections text[] not null default array['Lawn-Care']::text[];
grant update (allowed_sections) on public.five_star_crew to authenticated;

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
revoke all on function public.five_star_protect_crew_permissions() from public, anon, authenticated;
drop trigger if exists five_star_protect_crew_permissions on public.five_star_crew;
create trigger five_star_protect_crew_permissions before insert or update on public.five_star_crew
  for each row execute function public.five_star_protect_crew_permissions();

create table if not exists public.five_star_crew_accounts (
  profile_id uuid primary key references public.five_star_crew(id) on delete cascade,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  username text not null unique check (username ~ '^[a-z0-9._-]{3,32}$'),
  login_email text not null unique,
  pin_salt text not null,
  pin_hash text not null
);
alter table public.five_star_crew_accounts enable row level security;
revoke all on public.five_star_crew_accounts from public, anon, authenticated;
grant select, insert, update, delete on public.five_star_crew_accounts to service_role;

create or replace function public.five_star_sync_crew_username()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    update public.five_star_crew set login_username = null where id = old.profile_id;
    return old;
  end if;
  update public.five_star_crew set login_username = new.username where id = new.profile_id;
  return new;
end;
$$;
revoke all on function public.five_star_sync_crew_username() from public, anon, authenticated;
drop trigger if exists five_star_crew_username_sync on public.five_star_crew_accounts;
create trigger five_star_crew_username_sync after insert or update of username or delete
  on public.five_star_crew_accounts for each row execute function public.five_star_sync_crew_username();

create or replace function public.is_five_star_crew()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.five_star_crew_accounts where user_id = (select auth.uid())
  );
$$;
revoke all on function public.is_five_star_crew() from public, anon, authenticated;
grant execute on function public.is_five_star_crew() to authenticated;

create or replace function public.five_star_my_sections()
returns text[] language sql stable security definer set search_path = '' as $$
  select coalesce((
    select c.allowed_sections from public.five_star_crew c
    join public.five_star_crew_accounts a on a.profile_id = c.id
    where a.user_id = (select auth.uid())
  ), array[]::text[]);
$$;
revoke all on function public.five_star_my_sections() from public, anon, authenticated;
grant execute on function public.five_star_my_sections() to authenticated;

drop policy if exists five_star_crew_section_read on public.five_star_crew;
create policy five_star_crew_section_read on public.five_star_crew
  for select to authenticated using ('Crew' = any(public.five_star_my_sections()));
drop policy if exists five_star_crew_section_insert on public.five_star_crew;
create policy five_star_crew_section_insert on public.five_star_crew
  for insert to authenticated with check ('Crew' = any(public.five_star_my_sections()));
drop policy if exists five_star_crew_section_update on public.five_star_crew;
create policy five_star_crew_section_update on public.five_star_crew
  for update to authenticated using ('Crew' = any(public.five_star_my_sections()))
  with check ('Crew' = any(public.five_star_my_sections()));

drop policy if exists five_star_lawn_properties_crew_read on public.five_star_lawn_properties;
create policy five_star_lawn_properties_crew_read on public.five_star_lawn_properties
  for select to authenticated using ('Lawn-Care' = any(public.five_star_my_sections()));
drop policy if exists five_star_lawn_properties_crew_insert on public.five_star_lawn_properties;
create policy five_star_lawn_properties_crew_insert on public.five_star_lawn_properties
  for insert to authenticated with check ('Lawn-Care' = any(public.five_star_my_sections()));
drop policy if exists five_star_lawn_properties_crew_update on public.five_star_lawn_properties;
create policy five_star_lawn_properties_crew_update on public.five_star_lawn_properties
  for update to authenticated using ('Lawn-Care' = any(public.five_star_my_sections()))
  with check ('Lawn-Care' = any(public.five_star_my_sections()));
drop policy if exists five_star_lawn_work_crew_read on public.five_star_lawn_work;
create policy five_star_lawn_work_crew_read on public.five_star_lawn_work
  for select to authenticated using ('Lawn-Care' = any(public.five_star_my_sections()));
drop policy if exists five_star_lawn_work_crew_insert on public.five_star_lawn_work;
create policy five_star_lawn_work_crew_insert on public.five_star_lawn_work
  for insert to authenticated with check ('Lawn-Care' = any(public.five_star_my_sections()));
drop policy if exists five_star_lawn_work_crew_update on public.five_star_lawn_work;
create policy five_star_lawn_work_crew_update on public.five_star_lawn_work
  for update to authenticated using ('Lawn-Care' = any(public.five_star_my_sections()))
  with check ('Lawn-Care' = any(public.five_star_my_sections()));

create table if not exists public.five_star_crew_login_limits (
  limit_key text primary key,
  window_started_at timestamptz not null default now(),
  attempts integer not null default 0
);
alter table public.five_star_crew_login_limits enable row level security;
revoke all on public.five_star_crew_login_limits from public, anon, authenticated;

create or replace function public.five_star_reserve_login_attempt(username_hash text)
returns boolean language plpgsql security definer set search_path = '' as $$
declare global_count integer; user_count integer; key text;
begin
  if username_hash !~ '^[A-Za-z0-9_-]{43}$' then
    raise exception 'Invalid rate limit key';
  end if;
  key := 'user:' || username_hash;
  insert into public.five_star_crew_login_limits (limit_key) values ('global')
    on conflict do nothing;
  update public.five_star_crew_login_limits
    set attempts = case when window_started_at < now() - interval '15 minutes' then 1 else attempts + 1 end,
        window_started_at = case when window_started_at < now() - interval '15 minutes' then now() else window_started_at end
    where limit_key = 'global' returning attempts into global_count;
  if global_count > 100 then return false; end if;
  insert into public.five_star_crew_login_limits (limit_key) values (key)
    on conflict do nothing;
  update public.five_star_crew_login_limits
    set attempts = case when window_started_at < now() - interval '15 minutes' then 1 else attempts + 1 end,
        window_started_at = case when window_started_at < now() - interval '15 minutes' then now() else window_started_at end
    where limit_key = key returning attempts into user_count;
  return global_count <= 100 and user_count <= 5;
end;
$$;
create or replace function public.five_star_clear_login_attempts(username_hash text)
returns void language sql security definer set search_path = '' as $$
  delete from public.five_star_crew_login_limits where limit_key = 'user:' || username_hash;
$$;
revoke all on function public.five_star_reserve_login_attempt(text) from public, anon, authenticated;
revoke all on function public.five_star_clear_login_attempts(text) from public, anon, authenticated;
grant execute on function public.five_star_reserve_login_attempt(text) to service_role;
grant execute on function public.five_star_clear_login_attempts(text) to service_role;

commit;
