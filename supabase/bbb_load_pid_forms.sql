-- Apply in the Five Star project after bbb_load_workflow.sql. Safe to re-run.
--
-- PIDs become full job sites (name, address, contact person, contact phone) and each PID
-- controls which job types (Backfill, Excavation, Haul) can be logged against it and, per job
-- type, which extra fields the Log Load form asks for:
--   weight_in, weight_out, pickup_location, dropoff_location, pickup_time, dropoff_time
-- A load records its job type, Weight-In and Weight-Out in whole pounds, and the pick-up and drop-off
-- locations (PID numbers chosen from the company's PIDs). A truck is weighed loaded coming in
-- and empty going out, so weight_moved_lbs = Weight-In - Weight-Out, added up across every driver
-- for a PID.
begin;

-- Validates a PID's job settings:
-- {"backfill": {"allowed": bool, "fields": [..]}, "excavation": {...}, "haul": {...}}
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
                  ('weight_in', 'weight_out', 'pickup_location', 'dropoff_location', 'pickup_time', 'dropoff_time'))
               from pg_catalog.jsonb_array_elements(v -> 'fields') f) is not false)
        from pg_catalog.jsonb_each(settings) e(k, v)),
    false);
$$;
revoke all on function public.bbb_load_valid_job_settings(jsonb) from public, anon;
grant execute on function public.bbb_load_valid_job_settings(jsonb) to authenticated;

alter table public.bbb_load_pids
  add column if not exists name text not null default '' check (length(name) <= 200),
  add column if not exists address text not null default '' check (length(address) <= 500),
  add column if not exists contact_person text not null default '' check (length(contact_person) <= 200),
  add column if not exists contact_phone text not null default '' check (length(contact_phone) <= 100),
  -- Notes for drivers (route directions, gate codes...), shown at the top of Log Load for this PID.
  add column if not exists notes text not null default '' check (length(notes) <= 2000),
  -- When work at this PID started and ended (both optional).
  add column if not exists date_started date,
  add column if not exists date_ended date,
  -- Inactive PIDs are hidden from drivers and can't take new loads; history and reports stay.
  add column if not exists active boolean not null default true,
  -- Job status for organizing the PID list (separate from Active).
  add column if not exists job_status text not null default 'not_set' check (job_status in ('not_set', 'in_progress', 'finished')),
  -- Existing PIDs keep today's form: every job type, with pick-up and drop-off times.
  add column if not exists job_settings jsonb not null default
    '{"backfill": {"allowed": true, "fields": ["pickup_time", "dropoff_time"]},
      "excavation": {"allowed": true, "fields": ["pickup_time", "dropoff_time"]},
      "haul": {"allowed": true, "fields": ["pickup_time", "dropoff_time"]}}'::jsonb;
do $$ begin
  if not exists (select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.bbb_load_pids'::regclass and conname = 'bbb_load_pids_dates_in_order') then
    alter table public.bbb_load_pids add constraint bbb_load_pids_dates_in_order
      check (date_started is null or date_ended is null or date_ended >= date_started);
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.bbb_load_pids'::regclass and conname = 'bbb_load_pids_job_settings_valid') then
    alter table public.bbb_load_pids add constraint bbb_load_pids_job_settings_valid
      check (public.bbb_load_valid_job_settings(job_settings));
  end if;
end $$;
grant update (pid, name, address, contact_person, contact_phone, notes, date_started, date_ended, active, job_status, job_settings) on public.bbb_load_pids to authenticated;

-- Loads: job type, weights in pounds, and locations. The pick-up and drop-off locations are
-- stored as PID numbers in the existing destination columns. Times are only required when the PID's
-- form asks for them.
alter table public.bbb_load_records
  add column if not exists job_type text check (job_type in ('backfill', 'excavation', 'haul')),
  add column if not exists weight_in_lbs integer check (weight_in_lbs between 0 and 200000),
  add column if not exists weight_out_lbs integer check (weight_out_lbs between 0 and 200000),
  add column if not exists weight_moved_lbs integer generated always as (weight_in_lbs - weight_out_lbs) stored;
do $$ begin
  if not exists (select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.bbb_load_records'::regclass and conname = 'bbb_load_records_weight_out_not_more') then
    alter table public.bbb_load_records add constraint bbb_load_records_weight_out_not_more
      check (weight_out_lbs is null or weight_in_lbs is null or weight_out_lbs <= weight_in_lbs);
  end if;
end $$;
alter table public.bbb_load_records alter column pickup_time drop not null;
alter table public.bbb_load_records alter column dropoff_time drop not null;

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
    or (v_fields ? 'dropoff_time') <> (p_dropoff_time is not null) then
    raise exception 'The form for this PID has changed. Reopen Log Load and try again' using errcode = '22023';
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

-- Every new load is checked against the PID's Active box, whichever submit function it came through.
create or replace function public.bbb_load_records_require_active_pid()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.bbb_load_pids where company_id = new.company_id and pid = new.pid and not active) then
    raise exception 'This PID is inactive. Ask an admin to turn it back on' using errcode = '22023';
  end if;
  return new;
end;
$$;
drop trigger if exists bbb_load_records_require_active_pid on public.bbb_load_records;
create trigger bbb_load_records_require_active_pid before insert on public.bbb_load_records
  for each row execute function public.bbb_load_records_require_active_pid();
revoke all on function public.bbb_load_records_require_active_pid() from public, anon, authenticated;

-- Minutes from pick-up to drop-off for one load (null unless both times were recorded).
-- A drop-off earlier than the pick-up is taken as the next day.
create or replace function public.bbb_load_haul_minutes(p_pickup time, p_dropoff time)
returns integer language sql immutable set search_path = '' as $$
  select case when p_pickup is null or p_dropoff is null then null
    else (extract(epoch from (p_dropoff - p_pickup))::integer / 60 + case when p_dropoff < p_pickup then 1440 else 0 end) end;
$$;
grant execute on function public.bbb_load_haul_minutes(time, time) to authenticated;

-- Weight moved and haul time per PID, combined across drivers. Runs with the caller's permissions,
-- so admins and the BBB owner see company totals and drivers only see their own loads.
drop function if exists public.bbb_load_pid_totals(uuid, date, date);
create or replace function public.bbb_load_pid_totals(p_company_id uuid, p_from date default null, p_to date default null)
returns table (pid text, loads bigint, weighed_loads bigint, drivers bigint,
  weight_in_lbs bigint, weight_out_lbs bigint, weight_moved_lbs bigint, timed_loads bigint, haul_minutes bigint)
language sql stable security invoker set search_path = '' as $$
  select r.pid, count(*), count(r.weight_moved_lbs), count(distinct r.crew_id),
    coalesce(sum(r.weight_in_lbs), 0), coalesce(sum(r.weight_out_lbs), 0), coalesce(sum(r.weight_moved_lbs), 0),
    count(public.bbb_load_haul_minutes(r.pickup_time, r.dropoff_time)),
    coalesce(sum(public.bbb_load_haul_minutes(r.pickup_time, r.dropoff_time)), 0)
  from public.bbb_load_records r
  where r.company_id = p_company_id
    and (p_from is null or r.load_date >= p_from) and (p_to is null or r.load_date <= p_to)
  group by r.pid order by r.pid;
$$;
revoke all on function public.bbb_load_pid_totals(uuid, date, date) from public, anon;
grant execute on function public.bbb_load_pid_totals(uuid, date, date) to authenticated;

-- The site logs loads through bbb_load_submit_job, which enforces each PID's job types and required
-- fields. The older submit function from bbb_load_workflow.sql skips those rules, so it's retired.
revoke all on function public.bbb_load_submit(uuid, uuid, uuid, date, text, time, time, text, text) from public, anon, authenticated;

commit;
