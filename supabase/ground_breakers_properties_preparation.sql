-- REVIEW ONLY: unapplied draft. Depends on ground_breakers_staff_materials_preparation.sql.
-- Property writes require the separately reviewed trusted service to validate grapheme limits.
begin;

create table public.ground_breakers_pids (
  id uuid primary key default gen_random_uuid(),
  pid text collate "C" not null unique check (length(pid) > 0 and octet_length(pid) <= 4096),
  company text not null default '' check (length(company) <= 200),
  contact text not null default '' check (length(contact) <= 200),
  phone text not null default '' check (length(phone) <= 100),
  email text not null default '' check (length(email) <= 254),
  comments text not null default '' check (length(comments) <= 10000)
);
create table public.ground_breakers_properties (
  id uuid primary key default gen_random_uuid(),
  pid_id uuid not null unique references public.ground_breakers_pids(id),
  category text not null check (category in ('Haul', 'Construction', 'SOD', 'EPA', 'Space-Force')),
  status text not null check (status in ('Active', 'Inactive', 'Not set')),
  owner text not null check (length(owner) between 1 and 200 and length(btrim(owner)) > 0),
  phone text not null check (length(phone) between 1 and 100 and length(btrim(phone)) > 0),
  email text not null default '' check (length(email) <= 254),
  address text not null check (length(address) between 1 and 500 and length(btrim(address)) > 0),
  notes text not null default '' check (length(notes) <= 10000)
);
alter table public.ground_breakers_pids enable row level security;
alter table public.ground_breakers_properties enable row level security;
revoke all on public.ground_breakers_pids, public.ground_breakers_properties from public, anon, authenticated;
grant select on public.ground_breakers_pids, public.ground_breakers_properties to authenticated;
create policy ground_breakers_pids_read on public.ground_breakers_pids
  for select to authenticated using ((select public.ground_breakers_staff_role()) in ('owner', 'foreman', 'admin'));
create policy ground_breakers_properties_read on public.ground_breakers_properties
  for select to authenticated using ((select public.ground_breakers_staff_role()) in ('owner', 'foreman', 'admin'));

create function public.ground_breakers_active_destinations()
returns table (id uuid, pid text, address text, category text)
language sql stable security definer set search_path = ''
as $$
  select property.id, pid.pid, property.address, property.category
  from public.ground_breakers_properties property
  join public.ground_breakers_pids pid on pid.id = property.pid_id
  where property.status = 'Active'
    and (select public.ground_breakers_staff_role()) in ('owner', 'foreman', 'admin', 'truck_driver', 'operator', 'laborer');
$$;
revoke all on function public.ground_breakers_active_destinations() from public, anon;
grant execute on function public.ground_breakers_active_destinations() to authenticated;

-- This service-only function must receive an identity independently verified by the server.
-- It rechecks active membership in the same transaction as the write.
create function public.ground_breakers_save_pid(p_user uuid, p_id uuid, p_pid text, p_company text,
  p_contact text, p_phone text, p_email text, p_comments text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare saved uuid;
begin
  perform 1 from public.ground_breakers_staff_access
  where user_id = p_user and active and not must_change_password and role in ('owner', 'foreman', 'admin') for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  if length(btrim(p_company)) = 0 then raise exception 'Company is required' using errcode = '22023'; end if;
  if p_id is null then
    insert into public.ground_breakers_pids(pid, company, contact, phone, email, comments)
    values (p_pid, p_company, p_contact, p_phone, p_email, p_comments) returning id into saved;
  else
    update public.ground_breakers_pids
    set pid = p_pid, company = p_company, contact = p_contact, phone = p_phone,
        email = p_email, comments = p_comments where id = p_id returning id into saved;
    if saved is null then raise exception 'PID not found' using errcode = 'P0002'; end if;
  end if;
  return saved;
end;
$$;
revoke all on function public.ground_breakers_save_pid(uuid, uuid, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.ground_breakers_save_pid(uuid, uuid, text, text, text, text, text, text) to service_role;

create function public.ground_breakers_save_property(p_user uuid, p_property uuid, p_pid text,
  p_category text, p_status text, p_owner text, p_phone text, p_email text, p_address text, p_notes text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare target_pid uuid; old_pid uuid; saved uuid;
begin
  perform 1 from public.ground_breakers_staff_access
  where user_id = p_user and active and not must_change_password and role in ('owner', 'foreman', 'admin') for share;
  if not found then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  if p_property is not null then
    select pid_id into old_pid from public.ground_breakers_properties where id = p_property for update;
    if not found then raise exception 'Property not found' using errcode = 'P0002'; end if;
  end if;
  select id into target_pid from public.ground_breakers_pids where pid = p_pid collate "C" for update;
  if target_pid is null and old_pid is not null then
    update public.ground_breakers_pids set pid = p_pid where id = old_pid returning id into target_pid;
  elsif target_pid is null then
    insert into public.ground_breakers_pids(pid) values (p_pid) returning id into target_pid;
  end if;
  if p_property is null then
    insert into public.ground_breakers_properties(pid_id, category, status, owner, phone, email, address, notes)
    values (target_pid, p_category, p_status, p_owner, p_phone, p_email, p_address, p_notes) returning id into saved;
  else
    update public.ground_breakers_properties
    set pid_id = target_pid, category = p_category, status = p_status, owner = p_owner,
        phone = p_phone, email = p_email, address = p_address, notes = p_notes
    where id = p_property returning id into saved;
  end if;
  return saved;
end;
$$;
revoke all on function public.ground_breakers_save_property(uuid, uuid, text, text, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.ground_breakers_save_property(uuid, uuid, text, text, text, text, text, text, text, text) to service_role;

create function public.ground_breakers_save_pid_property(p_user uuid, p_pid_id uuid, p_pid text,
  p_company text, p_contact text, p_pid_phone text, p_pid_email text, p_comments text,
  p_category text, p_status text, p_owner text, p_phone text, p_email text, p_address text, p_notes text)
returns uuid language plpgsql security definer set search_path = ''
as $$
begin
  perform 1 from public.ground_breakers_staff_access
  where user_id = p_user and active and not must_change_password and role in ('owner', 'foreman', 'admin') for share;
  if not found then raise exception 'Access denied' using errcode = '42501'; end if;
  if p_pid_id is not null then
    perform 1 from public.ground_breakers_pids where id = p_pid_id for update;
    if not found then raise exception 'PID not found' using errcode = 'P0002'; end if;
    if exists (select 1 from public.ground_breakers_properties where pid_id = p_pid_id) then
      raise exception 'PID already linked' using errcode = '23505';
    end if;
  end if;
  perform public.ground_breakers_save_pid(p_user, p_pid_id, p_pid, p_company,
    p_contact, p_pid_phone, p_pid_email, p_comments);
  return public.ground_breakers_save_property(p_user, null, p_pid, p_category, p_status,
    p_owner, p_phone, p_email, p_address, p_notes);
end;
$$;
revoke all on function public.ground_breakers_save_pid_property(uuid, uuid, text, text, text, text, text, text, text, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.ground_breakers_save_pid_property(uuid, uuid, text, text, text, text, text, text, text, text, text, text, text, text, text) to service_role;

commit;
