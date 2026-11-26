-- REVIEW ONLY. Do not apply or enable without the security and deployment review in SUPABASE_SETUP.md.
-- Applies only to Dirtworks materials, not users or recorded history.
begin;

create table public.dirtworks_material_archive_config (
  singleton boolean primary key default true check (singleton),
  enabled boolean not null default false
);
alter table public.dirtworks_material_archive_config enable row level security;
revoke all on public.dirtworks_material_archive_config from public, anon, authenticated, service_role;

alter table public.dirtworks_materials
  add column archived_at timestamptz,
  add column archived_by uuid,
  add constraint dirtworks_material_archive_pair
    check ((archived_at is null) = (archived_by is null));

create table public.dirtworks_material_archive_events (
  id bigint generated always as identity primary key,
  material_id uuid not null references public.dirtworks_materials(id),
  actor_id uuid not null,
  archived boolean not null,
  created_at timestamptz not null default now()
);
alter table public.dirtworks_material_archive_events enable row level security;
revoke all on public.dirtworks_material_archive_events from public, anon, authenticated, service_role;

revoke insert, update, delete on public.dirtworks_materials from public, anon, authenticated;
grant insert (id, name), update (name) on public.dirtworks_materials to authenticated;

create policy dirtworks_materials_active_select on public.dirtworks_materials
  as restrictive for select to authenticated using (archived_at is null);
create policy dirtworks_materials_active_insert on public.dirtworks_materials
  as restrictive for insert to authenticated with check (archived_at is null and archived_by is null);
create policy dirtworks_materials_active_update on public.dirtworks_materials
  as restrictive for update to authenticated
  using (archived_at is null) with check (archived_at is null and archived_by is null);

create function public.dirtworks_material_protect_archive()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Materials must be archived, not deleted' using errcode = '42501';
  end if;
  if current_user = 'authenticated' and
    (new.archived_at is distinct from old.archived_at or new.archived_by is distinct from old.archived_by) then
    raise exception 'Use the material archive function' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.dirtworks_material_protect_archive() from public, anon, authenticated;
create trigger dirtworks_material_protect_archive
  before update or delete on public.dirtworks_materials
  for each row execute function public.dirtworks_material_protect_archive();

create function public.dirtworks_material_archive_available()
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null
    and exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid()))
    and exists (select 1 from public.dirtworks_material_archive_config where singleton and enabled);
$$;
revoke all on function public.dirtworks_material_archive_available() from public, anon, authenticated;
grant execute on function public.dirtworks_material_archive_available() to authenticated;

create function public.dirtworks_material_archive_list()
returns table (id uuid, name text, archived_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.dirtworks_material_archive_available() then
    raise exception 'Dirtworks material archive is unavailable' using errcode = '42501';
  end if;
  return query select m.id, m.name, m.archived_at
    from public.dirtworks_materials m order by m.name, m.id;
end;
$$;
revoke all on function public.dirtworks_material_archive_list() from public, anon, authenticated;
grant execute on function public.dirtworks_material_archive_list() to authenticated;

create function public.dirtworks_set_material_archived(p_id uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Dirtworks foreman access is required' using errcode = '42501';
  end if;
  perform 1 from public.dirtworks_foremen where user_id = (select auth.uid()) for share;
  if not found then
    raise exception 'Dirtworks foreman access is required' using errcode = '42501';
  end if;
  perform 1 from public.dirtworks_material_archive_config where singleton and enabled for share;
  if not found then
    raise exception 'Dirtworks material archive is unavailable' using errcode = '42501';
  end if;
  if p_id is null or p_archived is null then
    raise exception 'A material and archive action are required' using errcode = '22023';
  end if;
  update public.dirtworks_materials
    set archived_at = case when p_archived then now() else null end,
        archived_by = case when p_archived then (select auth.uid()) else null end
    where id = p_id and (archived_at is not null) is distinct from p_archived;
  if not found then
    raise exception 'Material not found or archive status changed' using errcode = 'P0002';
  end if;
  insert into public.dirtworks_material_archive_events (material_id, actor_id, archived)
    values (p_id, (select auth.uid()), p_archived);
end;
$$;
revoke all on function public.dirtworks_set_material_archived(uuid, boolean) from public, anon, authenticated;
grant execute on function public.dirtworks_set_material_archived(uuid, boolean) to authenticated;

create or replace function public.dirtworks_load_material_choices()
returns table (name text) language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.dirtworks_crew_accounts where user_id = (select auth.uid())) then
    raise exception 'A linked crew account is required' using errcode = '42501';
  end if;
  return query select m.name from public.dirtworks_materials m
    where m.archived_at is null order by m.name;
end;
$$;
revoke all on function public.dirtworks_load_material_choices() from public, anon, authenticated;
grant execute on function public.dirtworks_load_material_choices() to authenticated;

create function public.dirtworks_load_protect_archived_material()
returns trigger language plpgsql security definer set search_path = '' as $$
declare material_archived_at timestamptz;
begin
  if new.material is null then return new; end if;
  if tg_op = 'UPDATE' then
    if new.material is not distinct from old.material then return new; end if;
  end if;
  select m.archived_at into material_archived_at from public.dirtworks_materials m
    where lower(m.name) = lower(btrim(new.material)) for share;
  if found and material_archived_at is not null then
    raise exception 'Material is archived; refresh the material list' using errcode = '22023';
  end if;
  return new;
end;
$$;
revoke all on function public.dirtworks_load_protect_archived_material() from public, anon, authenticated;
create trigger dirtworks_load_protect_archived_material
  before insert or update of material on public.dirtworks_crew_logs
  for each row execute function public.dirtworks_load_protect_archived_material();

commit;
