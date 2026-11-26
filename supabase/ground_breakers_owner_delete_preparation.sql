-- REVIEW ONLY: unapplied. Requires the current staff, properties, loads and crew drafts.
-- The trusted service must verify the configured designated BBB owner on every call.
begin;

create table public.ground_breakers_owner_deletion_audit (
  id bigint generated always as identity primary key,
  actor_id uuid not null,
  record_kind text not null check (record_kind in ('load', 'property', 'crew')),
  record_id uuid not null,
  deleted_at timestamptz not null default now()
);
alter table public.ground_breakers_owner_deletion_audit enable row level security;
revoke all on public.ground_breakers_owner_deletion_audit from public, anon, authenticated;

create function public.ground_breakers_owner_delete_list(p_kind text)
returns table (id uuid, label text, version text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_kind = 'load' then
    return query select l.id, l.driver_name || ' - ' || l.truck || ' - ' || l.load_date::text, l.xmin::text
      from public.ground_breakers_loads l order by l.submitted_at desc, l.id limit 201;
  elsif p_kind = 'property' then
    return query select p.id, p.address, p.xmin::text from public.ground_breakers_properties p order by p.address, p.id limit 201;
  elsif p_kind = 'crew' then
    return query select c.id, c.first_name || ' ' || c.last_name || ' - ' || c.position, c.xmin::text
      from public.ground_breakers_crew c order by c.last_name, c.first_name, c.id limit 201;
  else raise exception 'Invalid record kind' using errcode = '22023';
  end if;
end;
$$;
revoke all on function public.ground_breakers_owner_delete_list(text) from public, anon, authenticated;
grant execute on function public.ground_breakers_owner_delete_list(text) to service_role;

create function public.ground_breakers_owner_delete(p_actor uuid, p_kind text, p_id uuid, p_version text)
returns boolean language plpgsql security definer set search_path = ''
as $$
declare deleted_driver uuid;
begin
  if p_actor is null or p_id is null or p_version is null or p_version !~ '^[0-9]{1,10}$' then
    raise exception 'Invalid request' using errcode = '22023';
  end if;
  if p_kind = 'load' then
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id::text, 0));
    delete from public.ground_breakers_loads where id = p_id and xmin::text = p_version returning driver_id into deleted_driver;
    if not found then
      if exists (select 1 from public.ground_breakers_loads where id = p_id) then
        raise exception 'Record changed' using errcode = '40001';
      end if;
      return false;
    end if;
    insert into public.ground_breakers_deleted_load_ids(id, driver_id) values (p_id, deleted_driver);
  elsif p_kind = 'property' then
    delete from public.ground_breakers_properties where id = p_id and xmin::text = p_version;
    if not found then
      if exists (select 1 from public.ground_breakers_properties where id = p_id) then
        raise exception 'Record changed' using errcode = '40001';
      end if;
      return false;
    end if;
  elsif p_kind = 'crew' then
    -- An unlinked profile may still be referenced by its login row; release it atomically with the delete.
    update public.ground_breakers_login_names set crew_id = null where crew_id = p_id;
    delete from public.ground_breakers_crew where id = p_id and xmin::text = p_version and driver_user_id is null;
    if not found then
      if exists (select 1 from public.ground_breakers_crew where id = p_id) then
        raise exception 'Unlink driver before deleting crew' using errcode = '55000';
      end if;
      return false;
    end if;
  else raise exception 'Invalid record kind' using errcode = '22023';
  end if;
  insert into public.ground_breakers_owner_deletion_audit(actor_id, record_kind, record_id)
    values (p_actor, p_kind, p_id);
  return true;
end;
$$;
revoke all on function public.ground_breakers_owner_delete(uuid, text, uuid, text) from public, anon, authenticated;
grant execute on function public.ground_breakers_owner_delete(uuid, text, uuid, text) to service_role;

commit;
