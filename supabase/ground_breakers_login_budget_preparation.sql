-- REVIEW ONLY: unapplied. Additional shared PIN-attempt budget; not a gateway or per-visitor limiter.
begin;

create table public.ground_breakers_login_global_budget (
  singleton boolean primary key default true check (singleton),
  window_started_at timestamptz not null,
  attempts integer not null check (attempts between 1 and 120)
);
create table public.ground_breakers_login_name_budget (
  username text collate "C" primary key check (username ~ '^[a-z0-9._-]{3,32}$'),
  window_started_at timestamptz not null,
  attempts integer not null check (attempts between 1 and 5)
);
alter table public.ground_breakers_login_global_budget enable row level security;
alter table public.ground_breakers_login_name_budget enable row level security;
revoke all on public.ground_breakers_login_global_budget, public.ground_breakers_login_name_budget
  from public, anon, authenticated;

create function public.ground_breakers_login_reserve_budget(p_username text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare reserved boolean; attempt_time timestamptz := clock_timestamp();
begin
  if p_username is null or p_username !~ '^[a-z0-9._-]{3,32}$' then return false; end if;
  insert into public.ground_breakers_login_global_budget as budget (singleton, window_started_at, attempts)
  values (true, attempt_time, 1)
  on conflict (singleton) do update
  set window_started_at = case when budget.window_started_at <= attempt_time - interval '1 minute'
        then attempt_time else budget.window_started_at end,
      attempts = case when budget.window_started_at <= attempt_time - interval '1 minute'
        then 1 else budget.attempts + 1 end
  where budget.window_started_at <= attempt_time - interval '1 minute' or budget.attempts < 120
  returning true into reserved;
  if not coalesce(reserved, false) then return false; end if;
  delete from public.ground_breakers_login_name_budget
    where window_started_at <= attempt_time - interval '15 minutes';
  reserved := false;
  insert into public.ground_breakers_login_name_budget as budget (username, window_started_at, attempts)
  values (p_username, attempt_time, 1)
  on conflict (username) do update set attempts = budget.attempts + 1
  where budget.attempts < 5
  returning true into reserved;
  return coalesce(reserved, false);
end;
$$;
revoke all on function public.ground_breakers_login_reserve_budget(text) from public, anon, authenticated;
grant execute on function public.ground_breakers_login_reserve_budget(text) to service_role;
commit;
