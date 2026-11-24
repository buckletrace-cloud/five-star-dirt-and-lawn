-- Run only in Dirtworks, after the foreman and crew login scripts.
begin;

create table if not exists public.dirtworks_materials (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 100 and name = btrim(name))
);
create unique index if not exists dirtworks_materials_name_unique
  on public.dirtworks_materials (lower(name));
alter table public.dirtworks_materials enable row level security;
revoke all on public.dirtworks_materials from public, anon, authenticated;
grant select, insert, update on public.dirtworks_materials to authenticated;
drop policy if exists dirtworks_materials_foreman on public.dirtworks_materials;
create policy dirtworks_materials_foreman on public.dirtworks_materials to authenticated
  using (exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())))
  with check (exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())));

create or replace function public.dirtworks_load_material_choices()
returns table (name text) language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.dirtworks_crew_accounts where user_id = (select auth.uid())) then
    raise exception 'A linked crew account is required' using errcode = '42501';
  end if;
  return query select m.name from public.dirtworks_materials m order by m.name;
end;
$$;
revoke all on function public.dirtworks_load_material_choices() from public, anon, authenticated;
grant execute on function public.dirtworks_load_material_choices() to authenticated;

commit;
