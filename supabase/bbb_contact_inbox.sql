-- Apply in the central Five Star project after five_star_owner_foremen.sql.
begin;

create table public.bbb_contact_messages (
  id uuid primary key default gen_random_uuid(),
  company_name text not null check (length(company_name) <= 200 and company_name ~ '[^[:space:]]'),
  name text not null check (length(name) <= 200 and name ~ '[^[:space:]]'),
  phone text not null check (phone ~ '^\([0-9]{3}\) [0-9]{3}-[0-9]{4}$'),
  email text not null check (
    length(email) <= 254
    and email ~ $email$^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$$email$
  ),
  subject text not null check (length(subject) <= 200 and subject ~ '[^[:space:]]'),
  body text not null check (
    length(body) <= 10000 and body ~ '[^[:space:]]'
    and cardinality(regexp_split_to_array(
      regexp_replace(body, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '[[:space:]]+'
    )) <= 250
  ),
  created_at timestamptz not null default now(),
  is_read boolean not null default false
);

create table public.bbb_customers (
  id uuid primary key default gen_random_uuid(),
  source_message_id uuid not null unique references public.bbb_contact_messages(id),
  company_name text not null,
  name text not null,
  phone text not null,
  email text not null,
  created_at timestamptz not null default now()
);

create table public.bbb_contact_attempt_budget (
  singleton boolean primary key default true check (singleton),
  window_started_at timestamptz not null default clock_timestamp(),
  attempts integer not null check (attempts between 1 and 120)
);

alter table public.bbb_contact_messages enable row level security;
alter table public.bbb_customers enable row level security;
alter table public.bbb_contact_attempt_budget enable row level security;
revoke all on public.bbb_contact_messages, public.bbb_customers, public.bbb_contact_attempt_budget
  from public, anon, authenticated, service_role;
grant insert (company_name, name, phone, email, subject, body)
  on public.bbb_contact_messages to service_role;
grant select on public.bbb_contact_messages, public.bbb_customers to authenticated;
grant update (is_read) on public.bbb_contact_messages to authenticated;

create function public.bbb_contact_reserve_attempt()
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  reserved boolean;
  attempt_time timestamptz := clock_timestamp();
begin
  insert into public.bbb_contact_attempt_budget as budget (singleton, window_started_at, attempts)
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
revoke all on function public.bbb_contact_reserve_attempt() from public, anon, authenticated, service_role;
grant execute on function public.bbb_contact_reserve_attempt() to service_role;

create policy bbb_contact_owner_read on public.bbb_contact_messages
  for select to authenticated
  using (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())));
create policy bbb_contact_owner_update on public.bbb_contact_messages
  for update to authenticated
  using (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())))
  with check (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())));
create policy bbb_customers_owner_read on public.bbb_customers
  for select to authenticated
  using (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())));

create function public.bbb_create_customer_from_message(p_message_id uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  customer_id uuid;
begin
  if auth.uid() is null or not exists (
    select 1 from public.bbb_owners where user_id = (select auth.uid())
  ) then
    raise exception 'BBB owner access is required' using errcode = '42501';
  end if;

  insert into public.bbb_customers (source_message_id, company_name, name, phone, email)
    select id, company_name, name, phone, email
    from public.bbb_contact_messages where id = p_message_id
    returning id into customer_id;
  if customer_id is null then
    raise exception 'Contact message not found' using errcode = 'P0002';
  end if;
  return customer_id;
end;
$$;
revoke all on function public.bbb_create_customer_from_message(uuid) from public, anon, authenticated;
grant execute on function public.bbb_create_customer_from_message(uuid) to authenticated;

commit;
