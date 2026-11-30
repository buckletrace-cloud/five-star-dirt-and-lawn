-- Public Contact Us / Get Quote limits and photo-cleanup heartbeat for the Netlify host.
-- Requires the gateway, contact and contact-budget drafts.
--  * Per visitor: at most 5 submissions per 10 minutes (visitor = keyed hash of the IP, never the IP itself).
--  * The contact-budget draft separately caps everyone combined at 120 per 10 minutes.
--  * The photo cleanup records when it last ran; submissions with photos stop if it hasn't run in 30 minutes.
begin;

create table public.ground_breakers_contact_visitors (
  visitor text primary key check (visitor ~ '^[0-9a-f]{64}$'),
  window_started_at timestamptz not null,
  attempts integer not null check (attempts between 1 and 5)
);
create index on public.ground_breakers_contact_visitors (window_started_at);
alter table public.ground_breakers_contact_visitors enable row level security;
revoke all on public.ground_breakers_contact_visitors from public, anon, authenticated;

create function public.ground_breakers_contact_reserve_visitor(p_visitor text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare reserved boolean; attempt_time timestamptz := clock_timestamp();
begin
  if p_visitor is null or p_visitor !~ '^[0-9a-f]{64}$' then return false; end if;
  delete from public.ground_breakers_contact_visitors where window_started_at < attempt_time - interval '20 minutes';
  insert into public.ground_breakers_contact_visitors as budget (visitor, window_started_at, attempts)
  values (p_visitor, attempt_time, 1)
  on conflict (visitor) do update
  set window_started_at = case when budget.window_started_at <= attempt_time - interval '10 minutes'
        then attempt_time else budget.window_started_at end,
      attempts = case when budget.window_started_at <= attempt_time - interval '10 minutes'
        then 1 else budget.attempts + 1 end
  where budget.window_started_at <= attempt_time - interval '10 minutes' or budget.attempts < 5
  returning true into reserved;
  return coalesce(reserved, false);
end;
$$;
revoke all on function public.ground_breakers_contact_reserve_visitor(text) from public, anon, authenticated;
grant execute on function public.ground_breakers_contact_reserve_visitor(text) to service_role;

create table public.ground_breakers_cleanup_heartbeat (
  singleton boolean primary key default true check (singleton),
  swept_at timestamptz not null
);
alter table public.ground_breakers_cleanup_heartbeat enable row level security;
revoke all on public.ground_breakers_cleanup_heartbeat from public, anon, authenticated;

create function public.ground_breakers_cleanup_record_sweep()
returns void language sql security definer set search_path = ''
as $$
  insert into public.ground_breakers_cleanup_heartbeat (singleton, swept_at) values (true, clock_timestamp())
  on conflict (singleton) do update set swept_at = excluded.swept_at;
$$;
create function public.ground_breakers_cleanup_is_fresh()
returns boolean language sql stable security definer set search_path = ''
as $$
  select coalesce((select swept_at > clock_timestamp() - interval '30 minutes'
    from public.ground_breakers_cleanup_heartbeat where singleton), false);
$$;
revoke all on function public.ground_breakers_cleanup_record_sweep(), public.ground_breakers_cleanup_is_fresh()
  from public, anon, authenticated;
grant execute on function public.ground_breakers_cleanup_record_sweep(), public.ground_breakers_cleanup_is_fresh()
  to service_role;

commit;
