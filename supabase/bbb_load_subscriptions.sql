-- Apply in the Five Star project after bbb_load_pid_forms.sql. Safe to re-run.
--
-- Self sign-up with a Square subscription for the Load Log.
--   * Anyone (a foreman or a self contractor) creates an email login, verifies it, then signs up:
--     the bbb-load-billing server function creates their company, their admin crew profile and
--     admin login link, and a subscription row, then charges their card through Square.
--   * Tiers are by number of logins ("users") in the company:
--       t15 = 1-15 users ($15/mo), t30 = 16-30 users ($25/mo), t50 = 31-50 users ($40/mo).
--     51+ users contact BBB Load Log.
--   * A company with a subscription can only log new loads while Square reports the subscription
--     ACTIVE and its latest invoice paid. Unpaid companies can still sign in, view and print.
--   * Companies the BBB owner set up by hand have no subscription row and keep working unlimited.
-- Only the server functions (service role) write subscription data.
begin;

create or replace function public.bbb_load_tier_limit(p_tier text)
returns integer language sql immutable set search_path = '' as $$
  select case p_tier when 't15' then 15 when 't30' then 30 when 't50' then 50 end;
$$;

create table if not exists public.bbb_load_subscriptions (
  company_id uuid primary key references public.bbb_load_companies(id) on delete cascade,
  tier text not null check (tier in ('t15', 't30', 't50')),
  square_customer_id text,
  square_card_id text,
  square_subscription_id text unique,
  square_status text not null default 'NONE'
    check (square_status in ('NONE', 'PENDING', 'ACTIVE', 'CANCELED', 'DEACTIVATED', 'PAUSED')),
  payment_ok boolean not null default false,
  charged_through date,
  canceled_date date,
  card_summary text not null default '' check (length(card_summary) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.bbb_load_subscriptions enable row level security;
revoke all on public.bbb_load_subscriptions from public, anon, authenticated;
grant select on public.bbb_load_subscriptions to authenticated;
grant select, insert, update, delete on public.bbb_load_subscriptions to service_role;
drop policy if exists bbb_load_subscriptions_admin_read on public.bbb_load_subscriptions;
create policy bbb_load_subscriptions_admin_read on public.bbb_load_subscriptions for select to authenticated
  using (public.bbb_load_is_company_admin(company_id));

-- True when the company may log new loads: hand-made companies (no subscription) always can;
-- subscribers only while Square says the subscription is active and paid.
create or replace function public.bbb_load_company_can_log(p_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((select s.square_status = 'ACTIVE' and s.payment_ok
    from public.bbb_load_subscriptions s where s.company_id = p_company), true);
$$;
revoke all on function public.bbb_load_company_can_log(uuid) from public, anon;
grant execute on function public.bbb_load_company_can_log(uuid) to authenticated, service_role;

-- Logins allowed for the company; null means unlimited (hand-made companies).
create or replace function public.bbb_load_company_user_limit(p_company uuid)
returns integer language sql stable security definer set search_path = '' as $$
  select public.bbb_load_tier_limit(s.tier) from public.bbb_load_subscriptions s where s.company_id = p_company;
$$;
revoke all on function public.bbb_load_company_user_limit(uuid) from public, anon;
grant execute on function public.bbb_load_company_user_limit(uuid) to authenticated, service_role;

-- Every new load is checked, whichever submit function it came through.
create or replace function public.bbb_load_records_require_active()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if not public.bbb_load_company_can_log(new.company_id) then
    raise exception 'This account''s subscription is not active. An admin can update payment under My Company → Subscription'
      using errcode = '42501';
  end if;
  return new;
end;
$$;
drop trigger if exists bbb_load_records_require_active on public.bbb_load_records;
create trigger bbb_load_records_require_active before insert on public.bbb_load_records
  for each row execute function public.bbb_load_records_require_active();
revoke all on function public.bbb_load_records_require_active() from public, anon, authenticated;

-- Logins can't exceed the tier's user count.
create or replace function public.bbb_load_members_enforce_limit()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  v_limit integer;
begin
  -- Serialize login creation per company so two at once can't both slip under the limit.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('bbb_load_members:' || new.company_id::text, 0));
  v_limit := public.bbb_load_company_user_limit(new.company_id);
  if v_limit is not null and (select count(*) from public.bbb_load_members where company_id = new.company_id) >= v_limit then
    raise exception 'This plan allows % users. Upgrade the plan under My Company → Subscription to add more', v_limit
      using errcode = '23514';
  end if;
  return new;
end;
$$;
drop trigger if exists bbb_load_members_enforce_limit on public.bbb_load_members;
create trigger bbb_load_members_enforce_limit before insert on public.bbb_load_members
  for each row execute function public.bbb_load_members_enforce_limit();
revoke all on function public.bbb_load_members_enforce_limit() from public, anon, authenticated;

-- Called only by the bbb-load-billing server function after it has checked the signed-in,
-- email-verified user. Creates the company, the person's admin crew profile, links their login
-- as the company admin, and starts an unpaid subscription row. Re-running returns the same company.
create or replace function public.bbb_load_create_subscriber(
  p_user uuid, p_company_name text, p_first_name text, p_last_name text, p_phone text, p_tier text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_member public.bbb_load_members%rowtype;
  v_email text;
  v_company uuid;
  v_crew uuid;
begin
  if p_user is null or p_tier not in ('t15', 't30', 't50')
    or length(btrim(coalesce(p_company_name, ''))) not between 1 and 200
    or length(btrim(coalesce(p_first_name, ''))) not between 1 and 100
    or length(btrim(coalesce(p_last_name, ''))) not between 1 and 100
    or length(coalesce(p_phone, '')) > 100 then
    raise exception 'Enter your name, business name, and plan' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('bbb_load_signup:' || p_user::text, 0));
  select * into v_member from public.bbb_load_members where user_id = p_user;
  if found then
    if v_member.role = 'admin' and exists (select 1 from public.bbb_load_subscriptions where company_id = v_member.company_id) then
      return v_member.company_id;
    end if;
    raise exception 'This login already belongs to a Load Log company' using errcode = '23505';
  end if;
  if exists (select 1 from public.bbb_owners where user_id = p_user) then
    raise exception 'BBB owner logins cannot sign up for a subscription' using errcode = '42501';
  end if;
  select email into v_email from auth.users where id = p_user;
  if v_email is null then raise exception 'Login not found' using errcode = '22023'; end if;

  insert into public.bbb_load_companies (name, contact_person, phone, email)
    values (btrim(p_company_name), btrim(p_first_name) || ' ' || btrim(p_last_name), coalesce(btrim(p_phone), ''), left(v_email, 254))
    returning id into v_company;
  insert into public.bbb_load_subscriptions (company_id, tier) values (v_company, p_tier);
  insert into public.bbb_load_crew (company_id, first_name, last_name, phone, role)
    values (v_company, btrim(p_first_name), btrim(p_last_name), coalesce(btrim(p_phone), ''), 'admin')
    returning id into v_crew;
  insert into public.bbb_load_members (user_id, company_id, role, crew_id) values (p_user, v_company, 'admin', v_crew);
  return v_company;
end;
$$;
revoke all on function public.bbb_load_create_subscriber(uuid, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.bbb_load_create_subscriber(uuid, text, text, text, text, text) to service_role;

-- What a company's admin sees under My Company → Subscription (also used for the user count).
create or replace function public.bbb_load_company_plan(p_company uuid)
returns table (tier text, user_limit integer, users bigint, can_log boolean, square_status text,
  payment_ok boolean, charged_through date, canceled_date date, card_summary text, has_card boolean)
language sql stable security definer set search_path = '' as $$
  select s.tier, public.bbb_load_tier_limit(s.tier),
    (select count(*) from public.bbb_load_members m where m.company_id = p_company),
    public.bbb_load_company_can_log(p_company), coalesce(s.square_status, 'NONE'), coalesce(s.payment_ok, false),
    s.charged_through, s.canceled_date, coalesce(s.card_summary, ''), s.square_card_id is not null
  from (select 1) one
  left join public.bbb_load_subscriptions s on s.company_id = p_company
  where public.bbb_load_is_company_admin(p_company);
$$;
revoke all on function public.bbb_load_company_plan(uuid) from public, anon;
grant execute on function public.bbb_load_company_plan(uuid) to authenticated;

-- The server functions read members and owners to check who is calling.
grant select on public.bbb_load_members, public.bbb_owners to service_role;
grant insert, update on public.bbb_load_companies to service_role;

commit;
