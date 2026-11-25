-- Run only in the Dirtworks project, after dirtworks_foreman.sql.
begin;

create table if not exists public.dirtworks_trucks (
  id uuid primary key default gen_random_uuid(),
  truck_number text not null unique check (length(truck_number) between 1 and 60 and truck_number = btrim(truck_number)),
  dot_number text not null check (length(dot_number) between 1 and 60 and dot_number = btrim(dot_number))
);

create table if not exists public.dirtworks_crew (
  id uuid primary key default gen_random_uuid(),
  last_name text not null check (length(last_name) between 1 and 100 and last_name = btrim(last_name)),
  first_name text not null check (length(first_name) between 1 and 100 and first_name = btrim(first_name)),
  phone text not null default '' check (length(phone) <= 40 and phone = btrim(phone)),
  category text not null check (category in ('Foreman', 'Operator', 'Truck Driver')),
  company text not null check (company in ('Dirtworks', 'Contractor')),
  truck_id uuid references public.dirtworks_trucks(id),
  comment text not null default '' check (length(comment) <= 2000)
);

alter table public.dirtworks_trucks enable row level security;
alter table public.dirtworks_crew enable row level security;
revoke all on public.dirtworks_trucks, public.dirtworks_crew from public, anon, authenticated;
grant select, insert, update on public.dirtworks_trucks, public.dirtworks_crew to authenticated;

drop policy if exists dirtworks_trucks_foreman on public.dirtworks_trucks;
create policy dirtworks_trucks_foreman on public.dirtworks_trucks to authenticated
  using (exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())))
  with check (exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())));
drop policy if exists dirtworks_crew_foreman on public.dirtworks_crew;
create policy dirtworks_crew_foreman on public.dirtworks_crew to authenticated
  using (exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())))
  with check (exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())));

commit;
