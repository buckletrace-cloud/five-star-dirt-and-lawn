-- Crew Active/Inactive status. Requires the staff, login, crew and archive-items drafts.
-- Inactive crew cannot sign in: their linked login is deactivated and old sessions are fenced.
-- Setting a crew member Active again re-enables their existing login with its current PIN.
-- Managers (owner, foreman, admin) change status through the trusted server only.
begin;

alter table public.ground_breakers_crew
  add column status text not null default 'Active' check (status in ('Active', 'Inactive'));

create table public.ground_breakers_crew_status_events (
  id bigint generated always as identity primary key,
  actor_id uuid not null references public.ground_breakers_staff_access(user_id),
  crew_id uuid not null,
  status text not null check (status in ('Active', 'Inactive')),
  created_at timestamptz not null default now()
);
alter table public.ground_breakers_crew_status_events enable row level security;
revoke all on public.ground_breakers_crew_status_events from public, anon, authenticated;

create function public.ground_breakers_set_crew_status(p_actor uuid, p_id uuid, p_status text)
returns text language plpgsql security definer set search_path = ''
as $$
declare crew_row record; linked uuid[];
begin
  if p_actor is null or p_id is null or p_status is null or p_status not in ('Active', 'Inactive') then
    raise exception 'Invalid request' using errcode = '22023';
  end if;
  perform 1 from public.ground_breakers_staff_access
  where user_id = p_actor and active and not must_change_password and role in ('owner', 'foreman', 'admin') for share;
  if not found then raise exception 'Access denied' using errcode = '42501'; end if;

  select id, status, archived_at, driver_user_id into crew_row
    from public.ground_breakers_crew where id = p_id for update;
  if not found then raise exception 'Crew profile not found' using errcode = 'P0002'; end if;
  if crew_row.archived_at is not null then
    raise exception 'Restore the crew profile before changing its status' using errcode = '55000';
  end if;

  select coalesce(array_agg(distinct u), '{}') into linked from (
    select crew_row.driver_user_id as u where crew_row.driver_user_id is not null
    union select l.user_id from public.ground_breakers_login_names l where l.crew_id = p_id
  ) users;
  if p_actor = any(linked) then
    raise exception 'You cannot change your own status' using errcode = '42501';
  end if;
  if crew_row.status = p_status then return lower(p_status); end if;

  update public.ground_breakers_crew set status = p_status where id = p_id;
  if p_status = 'Inactive' then
    update public.ground_breakers_staff_access
      set active = false, token_valid_after = clock_timestamp()
      where user_id = any(linked) and active and role <> 'owner';
  else
    update public.ground_breakers_staff_access
      set active = true, token_valid_after = clock_timestamp()
      where user_id = any(linked) and not active and not must_change_password and role <> 'owner';
  end if;
  insert into public.ground_breakers_crew_status_events(actor_id, crew_id, status) values (p_actor, p_id, p_status);
  return lower(p_status);
end;
$$;
revoke all on function public.ground_breakers_set_crew_status(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.ground_breakers_set_crew_status(uuid, uuid, text) to service_role;

-- A login linked to an Inactive crew profile cannot be switched back on by any other path
-- (for example an owner PIN reset); set the crew member Active first.
create function public.ground_breakers_block_inactive_crew_login()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.active and not old.active and exists (
    select 1 from public.ground_breakers_crew c
    where c.status = 'Inactive' and (c.driver_user_id = new.user_id or exists (
      select 1 from public.ground_breakers_login_names l where l.user_id = new.user_id and l.crew_id = c.id))
  ) then
    raise exception 'Set the crew member Active before enabling access' using errcode = '55000';
  end if;
  return new;
end;
$$;
revoke all on function public.ground_breakers_block_inactive_crew_login() from public, anon, authenticated;
create trigger ground_breakers_block_inactive_crew_login
  before update of active on public.ground_breakers_staff_access
  for each row execute function public.ground_breakers_block_inactive_crew_login();

commit;
