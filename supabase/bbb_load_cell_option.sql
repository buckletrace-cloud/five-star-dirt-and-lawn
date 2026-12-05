-- Apply in the Five Star project after bbb_load_haul_time_option.sql. Safe to re-run.
--
-- Cell is now a form option like Weight-In or Pick-up Time. Each PID turns it on per job type with the
-- "cell" field. When it's on, Log Load shows the Cell box and a cell from the company list is required;
-- when it's off, the box is hidden and no cell is saved.
-- Existing PIDs: Cell is turned on for every allowed job type at companies that already have Cells saved
-- (so they keep seeing it). Companies with no Cells saved start with it off. Only done the first time.
begin;

create or replace function public.bbb_load_valid_job_settings(settings jsonb)
returns boolean language sql immutable set search_path = '' as $$
  select coalesce(
    pg_catalog.jsonb_typeof(settings) = 'object'
    and (select pg_catalog.array_agg(k order by k) from pg_catalog.jsonb_object_keys(settings) k)
      = array['backfill', 'excavation', 'haul']
    and (select pg_catalog.bool_and(
          pg_catalog.jsonb_typeof(v) = 'object'
          and (select pg_catalog.array_agg(k order by k) from pg_catalog.jsonb_object_keys(v) k) = array['allowed', 'fields']
          and pg_catalog.jsonb_typeof(v -> 'allowed') = 'boolean'
          and pg_catalog.jsonb_typeof(v -> 'fields') = 'array'
          and (select pg_catalog.count(*) = pg_catalog.count(distinct f) and pg_catalog.bool_and(
                pg_catalog.jsonb_typeof(f) = 'string' and f #>> '{}' in
                  ('weight_in', 'weight_out', 'pickup_location', 'dropoff_location', 'pickup_time', 'dropoff_time', 'haul_time', 'cell'))
               from pg_catalog.jsonb_array_elements(v -> 'fields') f) is not false)
        from pg_catalog.jsonb_each(settings) e(k, v)),
    false);
$$;

create or replace function public.bbb_load_submit_job(
  p_request_id uuid, p_company_id uuid, p_crew_id uuid, p_date date, p_job_type text, p_pid text,
  p_material text, p_cell text default null,
  p_pickup_time time default null, p_dropoff_time time default null,
  p_weight_in integer default null, p_weight_out integer default null,
  p_pickup_pid text default null, p_dropoff_pid text default null
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_crew public.bbb_load_crew%rowtype;
  v_pid public.bbb_load_pids%rowtype;
  v_place public.bbb_load_pids%rowtype;
  v_existing public.bbb_load_records%rowtype;
  v_fields jsonb;
  v_number integer;
  v_cell text := nullif(btrim(coalesce(p_cell, '')), '');
  v_pickup text;
  v_dropoff text;
begin
  if (select auth.uid()) is null then raise exception 'Sign in is required' using errcode = '42501'; end if;
  if p_request_id is null or p_company_id is null or p_crew_id is null or p_date is null
    or p_job_type is null or p_job_type not in ('backfill', 'excavation', 'haul')
    or p_pid is null or length(btrim(p_pid)) = 0
    or p_material is null or length(btrim(p_material)) not between 1 and 200
    or (v_cell is not null and length(v_cell) > 50)
    or (p_weight_in is not null and p_weight_in not between 0 and 200000)
    or (p_weight_out is not null and p_weight_out not between 0 and 200000) then
    raise exception 'Enter valid load details' using errcode = '22023';
  end if;
  if p_weight_in is not null and p_weight_out is not null and p_weight_out > p_weight_in then
    raise exception 'Weight-Out cannot be more than Weight-In' using errcode = '22023';
  end if;
  if not public.bbb_load_is_company_admin(p_company_id) and not exists (
    select 1 from public.bbb_load_members where user_id = (select auth.uid())
      and role = 'driver' and company_id = p_company_id and crew_id = p_crew_id
  ) then raise exception 'You cannot submit a load for this driver' using errcode = '42501'; end if;
  select * into v_crew from public.bbb_load_crew where id = p_crew_id and company_id = p_company_id;
  if not found then raise exception 'Driver not found for this company' using errcode = '22023'; end if;

  select * into v_pid from public.bbb_load_pids where company_id = p_company_id and pid = p_pid;
  if not found then raise exception 'Choose a PID from the company list' using errcode = '22023'; end if;
  if not v_pid.active then raise exception 'This PID is inactive. Ask an admin to turn it back on' using errcode = '22023'; end if;
  if not coalesce((v_pid.job_settings -> p_job_type ->> 'allowed')::boolean, false) then
    raise exception 'This PID does not allow this job type' using errcode = '22023';
  end if;
  v_fields := v_pid.job_settings -> p_job_type -> 'fields';
  -- Every field the PID asks for is required; fields it doesn't ask for must be empty.
  if (v_fields ? 'weight_in') <> (p_weight_in is not null)
    or (v_fields ? 'weight_out') <> (p_weight_out is not null)
    or (v_fields ? 'pickup_location') <> (nullif(btrim(coalesce(p_pickup_pid, '')), '') is not null)
    or (v_fields ? 'dropoff_location') <> (nullif(btrim(coalesce(p_dropoff_pid, '')), '') is not null)
    or (v_fields ? 'pickup_time') <> (p_pickup_time is not null)
    or (v_fields ? 'dropoff_time') <> (p_dropoff_time is not null)
    or (v_fields ? 'cell') <> (v_cell is not null) then
    raise exception 'The form for this PID has changed. Reopen Log Load and try again' using errcode = '22023';
  end if;
  if v_fields ? 'cell' and not exists (
    select 1 from public.bbb_load_cells where company_id = p_company_id and cell = v_cell) then
    raise exception 'Choose a cell from the company list' using errcode = '22023';
  end if;
  if v_fields ? 'pickup_location' then
    select * into v_place from public.bbb_load_pids where company_id = p_company_id and pid = p_pickup_pid and active;
    if not found then raise exception 'Choose a pick-up location from the PID list' using errcode = '22023'; end if;
    v_pickup := v_place.pid;
  end if;
  if v_fields ? 'dropoff_location' then
    select * into v_place from public.bbb_load_pids where company_id = p_company_id and pid = p_dropoff_pid and active;
    if not found then raise exception 'Choose a drop-off location from the PID list' using errcode = '22023'; end if;
    v_dropoff := v_place.pid;
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_id::text, 0));
  select * into v_existing from public.bbb_load_records where id = p_request_id;
  if found then
    if v_existing.submitted_by is distinct from (select auth.uid())
      or v_existing.company_id is distinct from p_company_id or v_existing.crew_id is distinct from p_crew_id
      or v_existing.load_date is distinct from p_date or v_existing.pid is distinct from p_pid
      or v_existing.job_type is distinct from p_job_type
      or v_existing.pickup_time is distinct from p_pickup_time or v_existing.dropoff_time is distinct from p_dropoff_time
      or v_existing.material is distinct from btrim(p_material) or v_existing.cell is distinct from v_cell
      or v_existing.weight_in_lbs is distinct from p_weight_in
      or v_existing.weight_out_lbs is distinct from p_weight_out
      or v_existing.pickup_destination is distinct from v_pickup
      or v_existing.dropoff_destination is distinct from v_dropoff then
      raise exception 'This request was already used for a different load' using errcode = '22023';
    end if;
    return v_existing.load_number;
  end if;
  insert into public.bbb_load_day_counters (company_id, crew_id, load_date, last_number)
    values (p_company_id, p_crew_id, p_date, 1)
    on conflict (company_id, crew_id, load_date)
    do update set last_number = public.bbb_load_day_counters.last_number + 1
    returning last_number into v_number;
  insert into public.bbb_load_records (id, company_id, crew_id, submitted_by, load_date, load_number,
    driver_name, truck_number, pid, job_type, pickup_destination, dropoff_destination,
    pickup_time, dropoff_time, material, cell, weight_in_lbs, weight_out_lbs)
    values (p_request_id, p_company_id, p_crew_id, (select auth.uid()), p_date, v_number,
      concat_ws(' ', v_crew.first_name, v_crew.last_name), v_crew.truck_number, p_pid, p_job_type,
      v_pickup, v_dropoff, p_pickup_time, p_dropoff_time, btrim(p_material), v_cell,
      p_weight_in, p_weight_out);
  return v_number;
end;
$$;
revoke all on function public.bbb_load_submit_job(uuid, uuid, uuid, date, text, text, text, text, time, time, integer, integer, text, text)
  from public, anon, authenticated;
grant execute on function public.bbb_load_submit_job(uuid, uuid, uuid, date, text, text, text, text, time, time, integer, integer, text, text)
  to authenticated;

-- One-time: existing PIDs at companies that use Cells keep the Cell box.
create table if not exists public.bbb_load_one_time_changes (name text primary key, done_at timestamptz not null default now());
alter table public.bbb_load_one_time_changes enable row level security;
revoke all on public.bbb_load_one_time_changes from public, anon, authenticated;
do $$
begin
  if not exists (select 1 from public.bbb_load_one_time_changes where name = 'cell_form_option') then
    update public.bbb_load_pids p set job_settings = (
      select pg_catalog.jsonb_object_agg(k, case
        when (v ->> 'allowed')::boolean and not (v -> 'fields' ? 'cell')
          then pg_catalog.jsonb_set(v, '{fields}', (v -> 'fields') || '["cell"]'::jsonb)
        else v end)
      from pg_catalog.jsonb_each(p.job_settings) e(k, v))
    where exists (select 1 from public.bbb_load_cells c where c.company_id = p.company_id);
    insert into public.bbb_load_one_time_changes (name) values ('cell_form_option');
  end if;
end;
$$;

commit;
