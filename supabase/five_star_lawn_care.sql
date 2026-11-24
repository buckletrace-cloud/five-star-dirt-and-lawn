-- Apply to the Five Star project after five_star_admin.sql, when ready.
begin;

create table if not exists public.five_star_lawn_properties (
  id uuid primary key default gen_random_uuid(),
  owner_name text not null check (length(btrim(owner_name)) > 0),
  phone text not null check (length(btrim(phone)) > 0),
  address text not null check (length(btrim(address)) > 0),
  email text not null default '',
  property_notes text not null default '',
  created_at timestamptz not null default now()
);

alter table public.five_star_lawn_properties
  add column if not exists email text not null default '',
  add column if not exists property_notes text not null default '';

create table if not exists public.five_star_lawn_work (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.five_star_lawn_properties(id),
  description text not null check (
    description !~ '^[[:space:]]*$'
    and cardinality(regexp_split_to_array(btrim(description), '[[:space:]]+')) <= 50
  ),
  scheduled_date date not null,
  finished_date date,
  comment text not null default '',
  payment_status text check (payment_status in ('paid', 'unpaid')),
  amount_due numeric(12,2) check (amount_due >= 0),
  created_at timestamptz not null default now()
);

alter table public.five_star_lawn_work
  add column if not exists payment_status text check (payment_status in ('paid', 'unpaid')),
  add column if not exists amount_due numeric(12,2) check (amount_due >= 0);

create index if not exists five_star_lawn_work_property_date_idx
  on public.five_star_lawn_work (property_id, scheduled_date desc);

alter table public.five_star_lawn_properties enable row level security;
alter table public.five_star_lawn_work enable row level security;
revoke all on public.five_star_lawn_properties from public, anon, authenticated;
revoke all on public.five_star_lawn_work from public, anon, authenticated;
grant select, insert on public.five_star_lawn_properties to authenticated;
grant update (owner_name, phone, address, email, property_notes) on public.five_star_lawn_properties to authenticated;
grant select, insert, update on public.five_star_lawn_work to authenticated;

drop policy if exists five_star_lawn_properties_read on public.five_star_lawn_properties;
create policy five_star_lawn_properties_read on public.five_star_lawn_properties
  for select to authenticated
  using (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())));
drop policy if exists five_star_lawn_properties_insert on public.five_star_lawn_properties;
create policy five_star_lawn_properties_insert on public.five_star_lawn_properties
  for insert to authenticated
  with check (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())));
drop policy if exists five_star_lawn_properties_update on public.five_star_lawn_properties;
create policy five_star_lawn_properties_update on public.five_star_lawn_properties
  for update to authenticated
  using (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())))
  with check (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())));

drop policy if exists five_star_lawn_work_read on public.five_star_lawn_work;
create policy five_star_lawn_work_read on public.five_star_lawn_work
  for select to authenticated
  using (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())));
drop policy if exists five_star_lawn_work_insert on public.five_star_lawn_work;
create policy five_star_lawn_work_insert on public.five_star_lawn_work
  for insert to authenticated
  with check (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())));
drop policy if exists five_star_lawn_work_update on public.five_star_lawn_work;
create policy five_star_lawn_work_update on public.five_star_lawn_work
  for update to authenticated
  using (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())))
  with check (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())));

create or replace function public.five_star_create_lawn_property(
  p_owner_name text, p_phone text, p_address text, p_description text,
  p_scheduled_date date, p_finished_date date, p_comment text
) returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare new_property_id uuid;
begin
  insert into public.five_star_lawn_properties (owner_name, phone, address)
    values (btrim(p_owner_name), btrim(p_phone), btrim(p_address))
    returning id into new_property_id;
  insert into public.five_star_lawn_work (property_id, description, scheduled_date, finished_date, comment)
    values (new_property_id, btrim(p_description), p_scheduled_date, p_finished_date, coalesce(p_comment, ''));
  return new_property_id;
end;
$$;
revoke all on function public.five_star_create_lawn_property(text, text, text, text, date, date, text) from public, anon, authenticated;
grant execute on function public.five_star_create_lawn_property(text, text, text, text, date, date, text) to authenticated;

commit;
