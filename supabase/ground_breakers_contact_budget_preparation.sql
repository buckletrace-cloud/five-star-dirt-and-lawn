-- REVIEW ONLY: unapplied draft. This shared budget does not replace a trusted per-visitor limiter.
begin;
create table public.ground_breakers_contact_attempt_budget (
  singleton boolean primary key default true check (singleton),
  window_started_at timestamptz not null default clock_timestamp(),
  attempts integer not null check (attempts between 1 and 120)
);
alter table public.ground_breakers_contact_attempt_budget enable row level security;
revoke all on public.ground_breakers_contact_attempt_budget from public, anon, authenticated;

create function public.ground_breakers_contact_reserve_attempt()
returns boolean language plpgsql security definer set search_path = ''
as $$
declare reserved boolean; attempt_time timestamptz := clock_timestamp();
begin
  insert into public.ground_breakers_contact_attempt_budget as budget (singleton, window_started_at, attempts)
  values (true, attempt_time, 1)
  on conflict (singleton) do update
  set window_started_at = case
        when budget.window_started_at <= attempt_time - interval '10 minutes' then attempt_time
        else budget.window_started_at end,
      attempts = case
        when budget.window_started_at <= attempt_time - interval '10 minutes' then 1
        else budget.attempts + 1 end
  where budget.window_started_at <= attempt_time - interval '10 minutes' or budget.attempts < 120
  returning true into reserved;
  return coalesce(reserved, false);
end;
$$;
revoke all on function public.ground_breakers_contact_reserve_attempt() from public, anon, authenticated;
grant execute on function public.ground_breakers_contact_reserve_attempt() to service_role;
commit;
