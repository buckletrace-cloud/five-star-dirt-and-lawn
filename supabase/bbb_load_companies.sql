-- Apply in the Five Star project after five_star_owner_foremen.sql.
begin;

create table if not exists public.bbb_load_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 200),
  contact_person text not null default '' check (length(contact_person) <= 200),
  phone text not null default '' check (length(phone) <= 100),
  email text not null default '' check (length(email) <= 254),
  address text not null default '' check (length(address) <= 500),
  notes text not null default '' check (length(notes) <= 4000),
  created_at timestamptz not null default now()
);

create table if not exists public.bbb_load_crew (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.bbb_load_companies(id) on delete restrict,
  first_name text not null check (length(btrim(first_name)) between 1 and 100),
  last_name text not null check (length(btrim(last_name)) between 1 and 100),
  truck_number text not null default '' check (length(truck_number) <= 60),
  dot_number text not null default '' check (length(dot_number) <= 60),
  phone text not null default '' check (length(phone) <= 100),
  created_at timestamptz not null default now()
);

create index if not exists bbb_load_crew_company_idx on public.bbb_load_crew (company_id, last_name, first_name, id);

alter table public.bbb_load_companies enable row level security;
alter table public.bbb_load_crew enable row level security;
revoke all on public.bbb_load_companies, public.bbb_load_crew from public, anon, authenticated;
grant select, insert on public.bbb_load_companies, public.bbb_load_crew to authenticated;
grant update (name, contact_person, phone, email, address, notes) on public.bbb_load_companies to authenticated;

drop policy if exists bbb_load_companies_owner on public.bbb_load_companies;
create policy bbb_load_companies_owner on public.bbb_load_companies
  for all to authenticated
  using (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())))
  with check (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())));

drop policy if exists bbb_load_crew_owner on public.bbb_load_crew;
create policy bbb_load_crew_owner on public.bbb_load_crew
  for all to authenticated
  using (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())))
  with check (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())));

commit;
