-- Apply in the Five Star project after five_star_load_details.sql.
begin;

create table if not exists public.five_star_material_seed (
  singleton boolean primary key default true check (singleton)
);
alter table public.five_star_material_seed enable row level security;
revoke all on public.five_star_material_seed from public, anon, authenticated;

with first_setup as (
  insert into public.five_star_material_seed (singleton) values (true)
  on conflict do nothing returning singleton
)
insert into public.five_star_load_resources (name)
select initial.name from (values ('Topsoil'), ('Rock'), ('Trash')) as initial(name)
where exists (select 1 from first_setup)
on conflict do nothing;

grant select, insert, update on public.five_star_load_resources to authenticated;
drop policy if exists five_star_materials_admin on public.five_star_load_resources;
create policy five_star_materials_admin on public.five_star_load_resources to authenticated
  using (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())))
  with check (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())));

commit;
