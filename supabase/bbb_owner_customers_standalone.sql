-- Apply once to a separately verified project with BBB owner authorization.
-- This schema is independent of the deferred BBB Messages feature.
begin;

create table public.bbb_owner_customer_records (
  id uuid primary key default gen_random_uuid(),
  company_name text not null check (length(company_name) <= 200 and company_name ~ '[^[:space:]]'),
  name text not null default '' check (length(name) <= 200),
  phone text not null default '' check (length(phone) <= 40),
  email text not null default '' check (
    email = '' or (length(email) <= 254 and email ~ $email$^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$$email$)
  ),
  status text not null default 'customer' check (status in ('customer', 'prospect')),
  created_at timestamptz not null default now()
);

create table public.bbb_owner_customer_notes (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.bbb_owner_customer_records(id),
  body text not null check (
    length(body) <= 10000 and body ~ '[^[:space:]]'
    and cardinality(regexp_split_to_array(
      regexp_replace(body, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '[[:space:]]+'
    )) <= 250
  ),
  created_at timestamptz not null default now()
);
create index bbb_owner_customer_notes_customer_created
  on public.bbb_owner_customer_notes (customer_id, created_at desc, id);

alter table public.bbb_owner_customer_records enable row level security;
alter table public.bbb_owner_customer_notes enable row level security;
revoke all on public.bbb_owner_customer_records, public.bbb_owner_customer_notes
  from public, anon, authenticated, service_role;
grant select on public.bbb_owner_customer_records, public.bbb_owner_customer_notes to authenticated;
grant insert (company_name, name, phone, email, status)
  on public.bbb_owner_customer_records to authenticated;
grant update (company_name, name, phone, email, status)
  on public.bbb_owner_customer_records to authenticated;
grant insert (customer_id, body) on public.bbb_owner_customer_notes to authenticated;

create policy bbb_owner_customer_records_read on public.bbb_owner_customer_records
  for select to authenticated
  using (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())));
create policy bbb_owner_customer_records_insert on public.bbb_owner_customer_records
  for insert to authenticated
  with check (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())));
create policy bbb_owner_customer_records_update on public.bbb_owner_customer_records
  for update to authenticated
  using (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())))
  with check (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())));
create policy bbb_owner_customer_notes_read on public.bbb_owner_customer_notes
  for select to authenticated
  using (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())));
create policy bbb_owner_customer_notes_insert on public.bbb_owner_customer_notes
  for insert to authenticated
  with check (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())));

commit;
