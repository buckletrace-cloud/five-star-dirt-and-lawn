-- REVIEW ONLY: unapplied. Requires the staff, login and owner-suspension drafts.
-- A trusted service must verify the BBB owner before calling these functions.
begin;

create table public.ground_breakers_credential_resets (
  operation_id uuid primary key,
  actor_id uuid not null,
  target_id uuid not null references public.ground_breakers_staff_access(user_id),
  state text not null check (state in ('pending', 'temporary_password_installed')),
  started_at timestamptz not null default now(),
  completed_at timestamptz
);
create unique index ground_breakers_one_pending_reset
  on public.ground_breakers_credential_resets(target_id) where state = 'pending';
alter table public.ground_breakers_credential_resets enable row level security;
revoke all on public.ground_breakers_credential_resets from public, anon, authenticated;

create function public.ground_breakers_begin_credential_reset(p_operation uuid, p_actor uuid, p_target uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if p_operation is null or p_actor is null or p_target is null then
    raise exception 'Invalid reset request' using errcode = '22023';
  end if;
  perform 1 from public.ground_breakers_staff_access s
    join public.ground_breakers_login_names l on l.user_id = s.user_id
    where s.user_id = p_target and s.active and s.role in ('foreman', 'admin', 'truck_driver')
    for update of s;
  if not found then raise exception 'Account unavailable' using errcode = 'P0002'; end if;
  insert into public.ground_breakers_credential_resets(operation_id, actor_id, target_id, state)
    values (p_operation, p_actor, p_target, 'pending');
  update public.ground_breakers_staff_access set must_change_password = true where user_id = p_target;
end;
$$;
revoke all on function public.ground_breakers_begin_credential_reset(uuid, uuid, uuid) from public, anon, authenticated;
grant execute on function public.ground_breakers_begin_credential_reset(uuid, uuid, uuid) to service_role;

-- Call only after a provider response confirms the temporary password was installed.
-- An uncertain provider result must stay pending until separately reconciled.
create function public.ground_breakers_confirm_credential_reset(p_operation uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update public.ground_breakers_credential_resets
    set state = 'temporary_password_installed', completed_at = now()
    where operation_id = p_operation and state = 'pending';
  if not found then raise exception 'Pending reset unavailable' using errcode = 'P0002'; end if;
end;
$$;
revoke all on function public.ground_breakers_confirm_credential_reset(uuid) from public, anon, authenticated;
grant execute on function public.ground_breakers_confirm_credential_reset(uuid) to service_role;

commit;
