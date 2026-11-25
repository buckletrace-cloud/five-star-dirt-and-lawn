-- Apply once in a separate test project after bbb_contact_inbox.sql.
begin;

alter table public.bbb_customers alter column source_message_id drop not null;
alter table public.bbb_customers add column status text not null default 'customer'
  check (status in ('customer', 'prospect'));
alter table public.bbb_customers
  add constraint bbb_customer_company_valid check (length(company_name) <= 200 and company_name ~ '[^[:space:]]') not valid,
  add constraint bbb_customer_name_valid check (length(name) <= 200) not valid,
  add constraint bbb_customer_phone_valid check (length(phone) <= 40) not valid,
  add constraint bbb_customer_email_valid check (
    email = '' or (length(email) <= 254 and email ~ $email$^[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+(\.[A-Za-z0-9!#$%&'*+/=?^_`{|}~-]+)*@[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?(\.[A-Za-z0-9]([A-Za-z0-9-]*[A-Za-z0-9])?)+$$email$)
  ) not valid;

create table public.bbb_customer_posts (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.bbb_customers(id),
  body text not null check (
    length(body) <= 10000 and body ~ '[^[:space:]]'
    and cardinality(regexp_split_to_array(
      regexp_replace(body, '^[[:space:]]+|[[:space:]]+$', '', 'g'), '[[:space:]]+'
    )) <= 250
  ),
  created_at timestamptz not null default now()
);
create index bbb_customer_posts_customer_created on public.bbb_customer_posts (customer_id, created_at desc);
alter table public.bbb_customer_posts enable row level security;
revoke all on public.bbb_customer_posts from public, anon, authenticated, service_role;
grant select on public.bbb_customer_posts to authenticated;
grant insert (customer_id, body) on public.bbb_customer_posts to authenticated;
grant insert (company_name, name, phone, email, status) on public.bbb_customers to authenticated;
grant update (company_name, name, phone, email, status) on public.bbb_customers to authenticated;

create policy bbb_customers_owner_insert on public.bbb_customers
  for insert to authenticated
  with check (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())));
create policy bbb_customers_owner_update on public.bbb_customers
  for update to authenticated
  using (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())))
  with check (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())));
create policy bbb_customer_posts_owner_read on public.bbb_customer_posts
  for select to authenticated
  using (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())));
create policy bbb_customer_posts_owner_insert on public.bbb_customer_posts
  for insert to authenticated
  with check (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())));

commit;
