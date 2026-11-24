-- Run only in the Dirtworks project, after dirtworks_foreman.sql.
begin;
create table if not exists public.dirtworks_equipment_items (
  id uuid primary key default gen_random_uuid(),
  category text not null check (category in ('Equipment', 'Miscellaneous')),
  name text not null check (length(name) between 1 and 100 and name = btrim(name))
);
alter table public.dirtworks_equipment_items enable row level security;
revoke all on public.dirtworks_equipment_items from public, anon, authenticated;
grant select, insert, update on public.dirtworks_equipment_items to authenticated;
drop policy if exists dirtworks_equipment_foreman on public.dirtworks_equipment_items;
create policy dirtworks_equipment_foreman on public.dirtworks_equipment_items to authenticated
  using (exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())))
  with check (exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())));
commit;
