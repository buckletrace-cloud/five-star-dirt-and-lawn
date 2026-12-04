-- Apply in the Five Star project after bbb_load_subscriptions.sql (and bbb_load_edit_loads.sql). Safe to re-run.
--
-- Holiday promo: first month free.
--   * Anyone who signs up on or before the promo's last day (Central time) gets 30 days free,
--     with no card needed. Their company can log loads until free_until.
--   * If they add a card during the free month, the Square subscription is set to start on
--     free_until, so the first charge happens when the free month ends, not the day they add it.
--   * After free_until, the company needs an active, paid subscription like everyone else.
--   * Companies that signed up before this file was applied are not changed.
-- To change the promo's last day, edit bbb_load_promo_last_day() and run this file again.
begin;

alter table public.bbb_load_subscriptions add column if not exists free_until date;

-- Today in the business's time zone.
create or replace function public.bbb_load_today()
returns date language sql stable set search_path = '' as $$
  select (pg_catalog.now() at time zone 'America/Chicago')::date;
$$;

-- Last day a new sign-up still gets the free month.
create or replace function public.bbb_load_promo_last_day()
returns date language sql immutable set search_path = '' as $$
  select date '2027-01-08';
$$;

-- The free-until date a sign-up made right now would get, or null when no promo is running.
create or replace function public.bbb_load_promo_free_until()
returns date language sql stable set search_path = '' as $$
  select case when public.bbb_load_today() <= public.bbb_load_promo_last_day()
    then public.bbb_load_today() + 30 end;
$$;
revoke all on function public.bbb_load_promo_free_until() from public;
grant execute on function public.bbb_load_promo_free_until() to anon, authenticated, service_role;
grant execute on function public.bbb_load_promo_last_day() to anon, authenticated, service_role;
grant execute on function public.bbb_load_today() to anon, authenticated, service_role;

-- New subscription rows pick up the free month while the promo runs.
create or replace function public.bbb_load_subscriptions_promo()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if new.free_until is null then new.free_until := public.bbb_load_promo_free_until(); end if;
  return new;
end;
$$;
drop trigger if exists bbb_load_subscriptions_promo on public.bbb_load_subscriptions;
create trigger bbb_load_subscriptions_promo before insert on public.bbb_load_subscriptions
  for each row execute function public.bbb_load_subscriptions_promo();
revoke all on function public.bbb_load_subscriptions_promo() from public, anon, authenticated;

-- Hand-made companies (no subscription) always can; subscribers while paid, or during their free month.
create or replace function public.bbb_load_company_can_log(p_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select (s.square_status = 'ACTIVE' and s.payment_ok)
      or coalesce(s.free_until >= public.bbb_load_today(), false)
    from public.bbb_load_subscriptions s where s.company_id = p_company), true);
$$;
revoke all on function public.bbb_load_company_can_log(uuid) from public, anon;
grant execute on function public.bbb_load_company_can_log(uuid) to authenticated, service_role;

-- Same as before, plus free_until so My Company can show the free month.
drop function if exists public.bbb_load_company_plan(uuid);
create function public.bbb_load_company_plan(p_company uuid)
returns table (tier text, user_limit integer, users bigint, can_log boolean, square_status text,
  payment_ok boolean, charged_through date, canceled_date date, card_summary text, has_card boolean,
  free_until date)
language sql stable security definer set search_path = '' as $$
  select s.tier, public.bbb_load_tier_limit(s.tier),
    (select count(*) from public.bbb_load_members m where m.company_id = p_company),
    public.bbb_load_company_can_log(p_company), coalesce(s.square_status, 'NONE'), coalesce(s.payment_ok, false),
    s.charged_through, s.canceled_date, coalesce(s.card_summary, ''), s.square_card_id is not null,
    case when s.free_until >= public.bbb_load_today() then s.free_until end
  from (select 1) one
  left join public.bbb_load_subscriptions s on s.company_id = p_company
  where public.bbb_load_is_company_admin(p_company);
$$;
revoke all on function public.bbb_load_company_plan(uuid) from public, anon;
grant execute on function public.bbb_load_company_plan(uuid) to authenticated;

commit;
