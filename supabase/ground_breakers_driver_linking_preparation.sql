-- REVIEW ONLY: unapplied. Requires staff/materials, properties, loads, crew and login drafts.
begin;

create function public.ground_breakers_available_drivers()
returns table (user_id uuid, username text, role text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select public.ground_breakers_staff_role()) not in ('owner', 'foreman', 'admin')
     or (select public.ground_breakers_staff_role()) is null then
    raise exception 'Access denied' using errcode = '42501';
  end if;
  return query
    select s.user_id, l.username, s.role from public.ground_breakers_staff_access s
    join public.ground_breakers_login_names l on l.user_id = s.user_id
    where s.active and s.role in ('truck_driver', 'operator', 'laborer')
      and not exists (select 1 from public.ground_breakers_driver_assignments a where a.user_id = s.user_id)
    order by l.username;
end;
$$;
revoke all on function public.ground_breakers_available_drivers() from public, anon;
grant execute on function public.ground_breakers_available_drivers() to authenticated;

commit;
