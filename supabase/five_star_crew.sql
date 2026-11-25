-- Apply to the Five Star project after five_star_admin.sql.
begin;

create table if not exists public.five_star_crew (
  id uuid primary key default gen_random_uuid(),
  last_name text not null check (length(btrim(last_name)) > 0),
  first_name text not null check (length(btrim(first_name)) > 0),
  phone text not null default '',
  email text not null default '',
  address text not null default '',
  position text not null check (position in ('Owner', 'Foreman', 'Lawn Care', 'SOD', 'Truck Driver')),
  admin_privileges_requested boolean not null default false,
  comment text not null default '',
  created_at timestamptz not null default now()
);

alter table public.five_star_crew
  add column if not exists admin_privileges_requested boolean not null default false,
  add column if not exists comment text not null default '';

alter table public.five_star_crew drop constraint if exists five_star_crew_position_check;
alter table public.five_star_crew add constraint five_star_crew_position_check
  check (position in ('Owner', 'Foreman', 'Lawn Care', 'SOD', 'Truck Driver'));

alter table public.five_star_crew enable row level security;
revoke all on public.five_star_crew from public, anon, authenticated;
grant select, insert on public.five_star_crew to authenticated;
grant update (last_name, first_name, phone, email, address, position, admin_privileges_requested, comment) on public.five_star_crew to authenticated;

drop policy if exists five_star_crew_read on public.five_star_crew;
create policy five_star_crew_read on public.five_star_crew
  for select to authenticated
  using (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())));
drop policy if exists five_star_crew_insert on public.five_star_crew;
create policy five_star_crew_insert on public.five_star_crew
  for insert to authenticated
  with check (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())));
drop policy if exists five_star_crew_update on public.five_star_crew;
create policy five_star_crew_update on public.five_star_crew
  for update to authenticated
  using (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())))
  with check (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())));

commit;
