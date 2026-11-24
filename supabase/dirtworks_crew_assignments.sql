-- Run only in the Dirtworks project, after dirtworks_crew_login.sql and dirtworks_equipment_details.sql.
begin;

alter table public.dirtworks_crew
  add column if not exists equipment_item_id uuid references public.dirtworks_equipment_items(id);
alter table public.dirtworks_crew_logs
  add column if not exists truck_number text,
  add column if not exists equipment_type text,
  add column if not exists equipment_brand text,
  add column if not exists equipment_model text,
  add column if not exists equipment_serial text;

create or replace function public.dirtworks_current_crew_assignment()
returns table (truck_number text, equipment_type text, equipment_brand text, equipment_model text, equipment_serial text)
language sql stable security definer set search_path = '' as $$
  select t.truck_number, e.name, e.brand, e.model, e.serial_number
    from public.dirtworks_crew_accounts a
    join public.dirtworks_crew c on c.id = a.crew_id
    left join public.dirtworks_trucks t on t.id = c.truck_id
    left join public.dirtworks_equipment_items e on e.id = c.equipment_item_id
    where a.user_id = (select auth.uid());
$$;
revoke all on function public.dirtworks_current_crew_assignment() from public, anon, authenticated;
grant execute on function public.dirtworks_current_crew_assignment() to authenticated;

create or replace function public.dirtworks_add_crew_log(p_kind text, p_details text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_crew uuid; v_id uuid; v_details text := regexp_replace(p_details, E'^\\s+|\\s+$', '', 'g');
  v_truck text; v_type text; v_brand text; v_model text; v_serial text;
begin
  select c.id, t.truck_number, e.name, e.brand, e.model, e.serial_number
    into v_crew, v_truck, v_type, v_brand, v_model, v_serial
    from public.dirtworks_crew_accounts a
    join public.dirtworks_crew c on c.id = a.crew_id
    left join public.dirtworks_trucks t on t.id = c.truck_id
    left join public.dirtworks_equipment_items e on e.id = c.equipment_item_id
    where a.user_id = (select auth.uid());
  if v_crew is null then raise exception 'A linked crew account is required' using errcode = '42501'; end if;
  if p_kind not in ('Log Load', 'Operator') or p_kind is null
    or v_details is null or length(v_details) not between 1 and 2000 then
    raise exception 'Enter valid log details' using errcode = '22023';
  end if;
  insert into public.dirtworks_crew_logs (crew_id, user_id, kind, details, truck_number, equipment_type, equipment_brand, equipment_model, equipment_serial)
    values (v_crew, (select auth.uid()), p_kind, v_details, v_truck, v_type, v_brand, v_model, v_serial)
    returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.dirtworks_add_crew_log(text, text) from public, anon, authenticated;
grant execute on function public.dirtworks_add_crew_log(text, text) to authenticated;

commit;
