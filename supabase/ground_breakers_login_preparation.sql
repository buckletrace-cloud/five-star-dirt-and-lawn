-- REVIEW ONLY: unapplied. Requires the staff/materials draft and verified provisioning.
begin;

create table public.ground_breakers_login_names (
  username text collate "C" primary key
    check (username ~ '^[a-z0-9._-]{3,32}$'),
  user_id uuid not null unique references public.ground_breakers_staff_access(user_id),
  internal_email text collate "C" not null unique
    check (internal_email ~ '^gb-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}@ground-breakers[.]invalid$')
);
alter table public.ground_breakers_login_names enable row level security;
revoke all on public.ground_breakers_login_names from public, anon, authenticated;

create function public.ground_breakers_login_identity(p_username text)
returns table (user_id uuid, internal_email text, must_change_password boolean)
language sql stable security definer set search_path = ''
as $$
  select l.user_id, l.internal_email, s.must_change_password
  from public.ground_breakers_login_names l
  join public.ground_breakers_staff_access s on s.user_id = l.user_id
  where l.username = p_username and s.active;
$$;
revoke all on function public.ground_breakers_login_identity(text) from public, anon, authenticated;
grant execute on function public.ground_breakers_login_identity(text) to service_role;

commit;
