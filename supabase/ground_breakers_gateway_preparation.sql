-- REVIEW ONLY: unapplied. Requires the matching trusted Netlify gateway.
begin;

create table public.ground_breakers_gateway_nonces (
  nonce text primary key check (nonce ~ '^[0-9a-f]{32}$'),
  created_at timestamptz not null default clock_timestamp()
);
create index on public.ground_breakers_gateway_nonces (created_at);
create table public.ground_breakers_gateway_visitors (
  visitor text primary key check (visitor ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  attempts integer not null check (attempts between 1 and 20)
);
create index on public.ground_breakers_gateway_visitors (window_started_at);
alter table public.ground_breakers_gateway_nonces enable row level security;
alter table public.ground_breakers_gateway_visitors enable row level security;
revoke all on public.ground_breakers_gateway_nonces, public.ground_breakers_gateway_visitors
  from public, anon, authenticated;

create function public.ground_breakers_gateway_reserve_nonce(p_nonce text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare reserved boolean;
begin
  if p_nonce is null or p_nonce !~ '^[0-9a-f]{32}$' then return false; end if;
  delete from public.ground_breakers_gateway_nonces where created_at < clock_timestamp() - interval '2 minutes';
  insert into public.ground_breakers_gateway_nonces (nonce) values (p_nonce)
    on conflict do nothing returning true into reserved;
  return coalesce(reserved, false);
end;
$$;

create function public.ground_breakers_gateway_reserve_visitor(p_visitor text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare reserved boolean; attempt_time timestamptz := clock_timestamp();
begin
  if p_visitor is null or p_visitor !~ '^[0-9a-f]{64}$' then return false; end if;
  delete from public.ground_breakers_gateway_visitors where window_started_at < attempt_time - interval '2 minutes';
  insert into public.ground_breakers_gateway_visitors as budget (visitor, window_started_at, attempts)
  values (p_visitor, attempt_time, 1)
  on conflict (visitor) do update
  set window_started_at = case when budget.window_started_at <= attempt_time - interval '1 minute'
        then attempt_time else budget.window_started_at end,
      attempts = case when budget.window_started_at <= attempt_time - interval '1 minute'
        then 1 else budget.attempts + 1 end
  where budget.window_started_at <= attempt_time - interval '1 minute' or budget.attempts < 20
  returning true into reserved;
  return coalesce(reserved, false);
end;
$$;
revoke all on function public.ground_breakers_gateway_reserve_nonce(text),
  public.ground_breakers_gateway_reserve_visitor(text) from public, anon, authenticated;
grant execute on function public.ground_breakers_gateway_reserve_nonce(text),
  public.ground_breakers_gateway_reserve_visitor(text) to service_role;
commit;
