-- REVIEW ONLY: unapplied. Requires the Ground Breakers staff, properties, loads,
-- login, and crew preparation drafts. This archives addable setup records only;
-- recorded load/inbox/financial history requires a separately verified owner gate.
begin;

alter table public.ground_breakers_materials add column archived_at timestamptz, add column archived_by uuid;
alter table public.ground_breakers_properties add column archived_at timestamptz, add column archived_by uuid;
alter table public.ground_breakers_crew add column archived_at timestamptz, add column archived_by uuid;

create function public.ground_breakers_pid_is_visible(p_pid_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select (select public.ground_breakers_staff_role()) in ('owner', 'foreman', 'admin')
    and (not exists (select 1 from public.ground_breakers_properties p where p.pid_id = p_pid_id)
      or exists (select 1 from public.ground_breakers_properties p
        where p.pid_id = p_pid_id and p.archived_at is null));
$$;
revoke all on function public.ground_breakers_pid_is_visible(uuid) from public, anon;
grant execute on function public.ground_breakers_pid_is_visible(uuid) to authenticated;

create table public.ground_breakers_item_archive_events (
  id bigint generated always as identity primary key,
  actor_id uuid not null references public.ground_breakers_staff_access(user_id),
  record_kind text not null check (record_kind in ('material', 'property', 'crew')),
  record_id uuid not null,
  archived boolean not null,
  created_at timestamptz not null default now()
);
alter table public.ground_breakers_item_archive_events enable row level security;
revoke all on public.ground_breakers_item_archive_events from public, anon, authenticated;

drop policy if exists ground_breakers_materials_read on public.ground_breakers_materials;
create policy ground_breakers_materials_read on public.ground_breakers_materials
  for select to authenticated using (
    archived_at is null and (select public.ground_breakers_staff_role())
      in ('owner', 'foreman', 'admin', 'truck_driver', 'operator', 'laborer')
  );
drop policy if exists ground_breakers_properties_read on public.ground_breakers_properties;
create policy ground_breakers_properties_read on public.ground_breakers_properties
  for select to authenticated using (
    archived_at is null and (select public.ground_breakers_staff_role()) in ('owner', 'foreman', 'admin')
  );
drop policy if exists ground_breakers_crew_read on public.ground_breakers_crew;
create policy ground_breakers_crew_read on public.ground_breakers_crew
  for select to authenticated using (
    archived_at is null and (select public.ground_breakers_staff_role()) in ('owner', 'foreman', 'admin')
  );
drop policy if exists ground_breakers_pids_read on public.ground_breakers_pids;
create policy ground_breakers_pids_read on public.ground_breakers_pids
  for select to authenticated using ((select public.ground_breakers_pid_is_visible(id)));

create or replace function public.ground_breakers_active_destinations()
returns table (id uuid, pid text, address text, category text)
language sql stable security definer set search_path = ''
as $$
  select property.id, pid.pid, property.address, property.category
  from public.ground_breakers_properties property
  join public.ground_breakers_pids pid on pid.id = property.pid_id
  where property.status = 'Active' and property.archived_at is null
    and (select public.ground_breakers_staff_role()) in ('owner', 'foreman', 'admin', 'truck_driver', 'operator', 'laborer');
$$;

create function public.ground_breakers_archive_item_list(p_actor uuid, p_kind text,
  p_archived boolean, p_offset integer)
returns table (id uuid, label text, version text)
language plpgsql security definer set search_path = ''
as $$
begin
  if p_actor is null or p_kind is null or p_kind not in ('material', 'property', 'crew')
     or p_archived is null or p_offset is null or p_offset < 0 or p_offset > 1000000 or not exists (
    select 1 from public.ground_breakers_staff_access s
    where s.user_id = p_actor and s.active and not s.must_change_password
      and s.role in ('owner', 'foreman', 'admin')
  ) then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  if p_kind = 'material' then
    return query select m.id, m.name, m.xmin::text
      from public.ground_breakers_materials m where (m.archived_at is not null) = p_archived
      order by m.name, m.id offset p_offset limit 101;
  elsif p_kind = 'property' then
    return query select p.id, pid.pid || ' - ' || p.address, p.xmin::text
      from public.ground_breakers_properties p
      join public.ground_breakers_pids pid on pid.id = p.pid_id
      where (p.archived_at is not null) = p_archived order by p.address, p.id offset p_offset limit 101;
  else
    return query select c.id, c.last_name || ', ' || c.first_name || ' - ' || c.position, c.xmin::text
      from public.ground_breakers_crew c where (c.archived_at is not null) = p_archived
      order by c.last_name, c.first_name, c.id offset p_offset limit 101;
  end if;
end;
$$;
revoke all on function public.ground_breakers_archive_item_list(uuid, text, boolean, integer) from public, anon, authenticated;
grant execute on function public.ground_breakers_archive_item_list(uuid, text, boolean, integer) to service_role;

create function public.ground_breakers_set_item_archived(p_actor uuid, p_kind text, p_id uuid,
  p_version text, p_archived boolean)
returns text language plpgsql security definer set search_path = ''
as $$
declare changed integer; linked_user uuid;
begin
  if p_actor is null or p_id is null or p_archived is null or p_kind is null
     or p_kind not in ('material', 'property', 'crew')
     or p_version is null or p_version !~ '^[0-9]{1,10}$'
     or not exists (
       select 1 from public.ground_breakers_staff_access s
       where s.user_id = p_actor and s.active and not s.must_change_password
         and s.role in ('owner', 'foreman', 'admin')
     ) then
    raise exception 'Access denied or invalid request' using errcode = '42501';
  end if;

  if p_kind = 'material' then
    update public.ground_breakers_materials
      set archived_at = case when p_archived then now() else null end,
          archived_by = case when p_archived then p_actor else null end
      where id = p_id and xmin::text = p_version
        and (archived_at is not null) is distinct from p_archived;
  elsif p_kind = 'property' then
    update public.ground_breakers_properties
      set archived_at = case when p_archived then now() else null end,
          archived_by = case when p_archived then p_actor else null end
      where id = p_id and xmin::text = p_version
        and (archived_at is not null) is distinct from p_archived;
  else
    update public.ground_breakers_crew
      set archived_at = case when p_archived then now() else null end,
          archived_by = case when p_archived then p_actor else null end
      where id = p_id and xmin::text = p_version
        and (archived_at is not null) is distinct from p_archived
      returning driver_user_id into linked_user;
  end if;
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Record not found or changed' using errcode = '40001'; end if;

  if p_kind = 'crew' and p_archived then
    update public.ground_breakers_staff_access s
      set active = false, token_valid_after = clock_timestamp()
      where s.active and (s.user_id = linked_user or exists (
        select 1 from public.ground_breakers_login_names l
        where l.crew_id = p_id and l.user_id = s.user_id
      ));
  end if;
  insert into public.ground_breakers_item_archive_events(actor_id, record_kind, record_id, archived)
    values (p_actor, p_kind, p_id, p_archived);
  return case when p_archived then 'archived' else 'restored' end;
end;
$$;
revoke all on function public.ground_breakers_set_item_archived(uuid, text, uuid, text, boolean)
  from public, anon, authenticated;
grant execute on function public.ground_breakers_set_item_archived(uuid, text, uuid, text, boolean) to service_role;

-- Archived crew logins remain inactive even after profile restoration.
create function public.ground_breakers_block_archived_crew_login()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if new.active and exists (
    select 1 from public.ground_breakers_login_names l
    join public.ground_breakers_crew c on c.id = l.crew_id
    where l.user_id = new.user_id and c.archived_at is not null
  ) then
    raise exception 'Restore the crew profile before enabling access' using errcode = '55000';
  end if;
  return new;
end;
$$;
revoke all on function public.ground_breakers_block_archived_crew_login() from public, anon, authenticated;
create trigger ground_breakers_block_archived_crew_login
  before update of active on public.ground_breakers_staff_access
  for each row execute function public.ground_breakers_block_archived_crew_login();

create function public.ground_breakers_guard_archived_item_edits()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.archived_at is not null and new.archived_at is not distinct from old.archived_at then
    raise exception 'Restore the record before editing it' using errcode = '55000';
  end if;
  return new;
end;
$$;
revoke all on function public.ground_breakers_guard_archived_item_edits() from public, anon, authenticated;
create trigger ground_breakers_guard_archived_property_edits
  before update on public.ground_breakers_properties
  for each row execute function public.ground_breakers_guard_archived_item_edits();
create trigger ground_breakers_guard_archived_crew_edits
  before update on public.ground_breakers_crew
  for each row execute function public.ground_breakers_guard_archived_item_edits();

create function public.ground_breakers_guard_archived_pid_edits()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if exists (select 1 from public.ground_breakers_properties p
    where p.pid_id = old.id and p.archived_at is not null) then
    raise exception 'Restore the property before editing its PID' using errcode = '55000';
  end if;
  return new;
end;
$$;
revoke all on function public.ground_breakers_guard_archived_pid_edits() from public, anon, authenticated;
create trigger ground_breakers_guard_archived_pid_edits
  before update on public.ground_breakers_pids
  for each row execute function public.ground_breakers_guard_archived_pid_edits();

create function public.ground_breakers_guard_load_targets()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.ground_breakers_properties
    where id = new.property_id and status = 'Active' and archived_at is null for share;
  if not found then raise exception 'Destination unavailable' using errcode = 'P0002'; end if;
  perform 1 from public.ground_breakers_materials
    where id = new.material_id and archived_at is null for share;
  if not found then raise exception 'Material unavailable' using errcode = 'P0002'; end if;
  return new;
end;
$$;
revoke all on function public.ground_breakers_guard_load_targets() from public, anon, authenticated;
create trigger ground_breakers_guard_load_targets
  before insert on public.ground_breakers_loads
  for each row execute function public.ground_breakers_guard_load_targets();

commit;
