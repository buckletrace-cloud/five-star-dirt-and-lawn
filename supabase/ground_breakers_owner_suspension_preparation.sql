-- REVIEW ONLY: unapplied. Requires staff/materials and login drafts plus a verified BBB-owner bridge.
begin;

create table public.ground_breakers_account_events (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  target_id uuid not null references public.ground_breakers_staff_access(user_id),
  action text not null check (action = 'suspend'),
  created_at timestamptz not null default now()
);
alter table public.ground_breakers_account_events enable row level security;
revoke all on public.ground_breakers_account_events from public, anon, authenticated;

create function public.ground_breakers_suspend_login(p_actor uuid, p_target uuid)
returns text language plpgsql security definer set search_path = ''
as $$
declare was_active boolean;
begin
  if p_actor is null or p_target is null then raise exception 'Invalid request' using errcode = '22023'; end if;
  select s.active into was_active
  from public.ground_breakers_staff_access s
  join public.ground_breakers_login_names l on l.user_id = s.user_id
  where s.user_id = p_target and s.role in ('foreman', 'admin', 'truck_driver', 'operator', 'laborer')
  for update of s;
  if not found then return 'missing'; end if;
  if not was_active then return 'already_suspended'; end if;
  update public.ground_breakers_staff_access set active = false where user_id = p_target;
  insert into public.ground_breakers_account_events(actor_id,target_id,action)
    values (p_actor,p_target,'suspend');
  return 'suspended';
end;
$$;
revoke all on function public.ground_breakers_suspend_login(uuid,uuid) from public, anon, authenticated;
grant execute on function public.ground_breakers_suspend_login(uuid,uuid) to service_role;

create function public.ground_breakers_list_logins()
returns table (user_id uuid, username text, role text, active boolean)
language sql stable security definer set search_path = ''
as $$
  select s.user_id, l.username, s.role, s.active
  from public.ground_breakers_staff_access s
  join public.ground_breakers_login_names l on l.user_id = s.user_id
  where s.role in ('foreman', 'admin', 'truck_driver', 'operator', 'laborer')
  order by l.username
  limit 201;
$$;
revoke all on function public.ground_breakers_list_logins() from public, anon, authenticated;
grant execute on function public.ground_breakers_list_logins() to service_role;

commit;
