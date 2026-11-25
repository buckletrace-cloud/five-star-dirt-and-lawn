-- REVIEW ONLY: unapplied draft. Depends on staff/materials, properties and loads drafts.
-- Crew profiles do not create accounts or grant staff membership.
begin;
create table public.ground_breakers_crew (
  id uuid primary key default gen_random_uuid(),
  first_name text not null check (length(first_name) between 1 and 100 and length(btrim(first_name)) > 0),
  last_name text not null check (length(last_name) between 1 and 100 and length(btrim(last_name)) > 0),
  truck text not null default '' check (length(truck) <= 60),
  dot text not null default '' check (length(dot) <= 60),
  phone text not null default '' check (length(phone) <= 100),
  company text not null default '' check (length(company) <= 200),
  position text not null check (position in ('Foreman', 'Admin', 'Truck Driver', 'Operator', 'Laborer')),
  driver_user_id uuid unique references public.ground_breakers_staff_access(user_id),
  check (driver_user_id is null or (position = 'Truck Driver' and length(btrim(truck)) > 0))
);
alter table public.ground_breakers_driver_assignments
  add column crew_id uuid unique references public.ground_breakers_crew(id);
alter table public.ground_breakers_crew enable row level security;
revoke all on public.ground_breakers_crew from public, anon, authenticated;
grant select on public.ground_breakers_crew to authenticated;
create policy ground_breakers_crew_read on public.ground_breakers_crew for select to authenticated
  using ((select public.ground_breakers_staff_role()) in ('owner', 'foreman', 'admin'));

create function public.ground_breakers_save_crew(p_user uuid, p_id uuid, p_first text, p_last text,
  p_truck text, p_dot text, p_phone text, p_company text, p_position text, p_driver uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare saved uuid; old_driver uuid; old_active boolean; existing_crew uuid;
begin
  perform 1 from public.ground_breakers_staff_access
  where user_id = p_user and active and not must_change_password and role in ('owner', 'foreman', 'admin') for share;
  if not found then raise exception 'Access denied' using errcode = '42501'; end if;
  if p_id is not null then
    select driver_user_id into old_driver from public.ground_breakers_crew where id = p_id for update;
    if not found then raise exception 'Crew profile not found' using errcode = 'P0002'; end if;
  end if;
  if old_driver is not null and old_driver is distinct from p_driver then
    select active into old_active from public.ground_breakers_staff_access where user_id = old_driver for update;
    if old_active then raise exception 'Suspend existing driver access before unlinking' using errcode = '55000'; end if;
  end if;
  if p_driver is not null then
    if p_position <> 'Truck Driver' or length(btrim(p_truck)) = 0 then
      raise exception 'Driver and truck required' using errcode = '22023';
    end if;
    perform 1 from public.ground_breakers_staff_access
    where user_id = p_driver and active and role = 'truck_driver' for share;
    if not found then raise exception 'Driver membership unavailable' using errcode = 'P0002'; end if;
    select crew_id into existing_crew from public.ground_breakers_driver_assignments
    where user_id = p_driver for update;
    if found and (p_id is null or existing_crew is distinct from p_id) then
      raise exception 'Driver assignment already exists' using errcode = '23505';
    end if;
  end if;
  if p_id is null then
    insert into public.ground_breakers_crew(first_name,last_name,truck,dot,phone,company,position,driver_user_id)
    values (p_first,p_last,p_truck,p_dot,p_phone,p_company,p_position,p_driver) returning id into saved;
  else
    update public.ground_breakers_crew set first_name=p_first,last_name=p_last,truck=p_truck,
      dot=p_dot,phone=p_phone,company=p_company,position=p_position,driver_user_id=p_driver
    where id=p_id returning id into saved;
  end if;
  if old_driver is not null and old_driver is distinct from p_driver then
    delete from public.ground_breakers_driver_assignments where user_id = old_driver and crew_id = saved;
  end if;
  if p_driver is not null then
    insert into public.ground_breakers_driver_assignments(user_id,driver_name,truck,crew_id)
    values (p_driver, p_first || ' ' || p_last, p_truck, saved)
    on conflict (user_id) do update set driver_name=excluded.driver_name, truck=excluded.truck
      where public.ground_breakers_driver_assignments.crew_id = excluded.crew_id;
    if not found then raise exception 'Driver assignment conflict' using errcode = '23505'; end if;
  end if;
  return saved;
end;
$$;
revoke all on function public.ground_breakers_save_crew(uuid,uuid,text,text,text,text,text,text,text,uuid)
  from public, anon, authenticated;
grant execute on function public.ground_breakers_save_crew(uuid,uuid,text,text,text,text,text,text,text,uuid) to service_role;
commit;
