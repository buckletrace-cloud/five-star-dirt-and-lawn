-- Apply in the Five Star project after bbb_load_subscriptions.sql.
-- Safe to re-run.
--
-- Company admins (and the BBB owner) can correct a load after it was submitted: job type, PID,
-- pick-up / drop-off locations and times, material, cell, Weight-In and Weight-Out.
-- The driver, load date and load number stay as they were, since load numbers count up per driver
-- per day. Drivers still can't change a load once it's submitted.
--
-- Edits are corrections, so they aren't held to the PID's current form: a PID's form may have
-- changed since the load was logged. The values themselves are still checked (weights in range,
-- Weight-Out not above Weight-In, PIDs from this company). Each load keeps who edited it last and when.
begin;

alter table public.bbb_load_records
  add column if not exists edited_at timestamptz,
  add column if not exists edited_by uuid references auth.users(id);

create or replace function public.bbb_load_admin_update_job(
  p_load_id uuid, p_job_type text, p_pid text, p_material text, p_cell text default null,
  p_pickup_time time default null, p_dropoff_time time default null,
  p_weight_in integer default null, p_weight_out integer default null,
  p_pickup_pid text default null, p_dropoff_pid text default null
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_load public.bbb_load_records%rowtype;
  v_cell text := nullif(btrim(coalesce(p_cell, '')), '');
  v_pickup text := nullif(btrim(coalesce(p_pickup_pid, '')), '');
  v_dropoff text := nullif(btrim(coalesce(p_dropoff_pid, '')), '');
begin
  if (select auth.uid()) is null then raise exception 'Sign in is required' using errcode = '42501'; end if;
  if p_load_id is null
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

  select * into v_load from public.bbb_load_records where id = p_load_id for update;
  if not found or not public.bbb_load_is_company_admin(v_load.company_id) then
    raise exception 'Only a company admin can edit this load' using errcode = '42501';
  end if;
  -- archived_at only exists once bbb_load_history_archive.sql is applied.
  if (pg_catalog.to_jsonb(v_load) ->> 'archived_at') is not null then
    raise exception 'This load is archived and cannot be edited' using errcode = '22023';
  end if;
  if not public.bbb_load_company_can_log(v_load.company_id) then
    raise exception 'This account''s subscription is not active. An admin can update payment under My Company → Subscription'
      using errcode = '42501';
  end if;
  if not exists (select 1 from public.bbb_load_pids where company_id = v_load.company_id and pid = p_pid) then
    raise exception 'Choose a PID from the company list' using errcode = '22023';
  end if;
  if v_pickup is not null and not exists (
    select 1 from public.bbb_load_pids where company_id = v_load.company_id and pid = v_pickup) then
    raise exception 'Choose a pick-up location from the PID list' using errcode = '22023';
  end if;
  if v_dropoff is not null and not exists (
    select 1 from public.bbb_load_pids where company_id = v_load.company_id and pid = v_dropoff) then
    raise exception 'Choose a drop-off location from the PID list' using errcode = '22023';
  end if;

  update public.bbb_load_records set
    job_type = p_job_type, pid = p_pid, material = btrim(p_material), cell = v_cell,
    pickup_time = p_pickup_time, dropoff_time = p_dropoff_time,
    weight_in_lbs = p_weight_in, weight_out_lbs = p_weight_out,
    pickup_destination = v_pickup, dropoff_destination = v_dropoff,
    edited_at = now(), edited_by = (select auth.uid())
  where id = p_load_id;
end;
$$;
revoke all on function public.bbb_load_admin_update_job(uuid, text, text, text, text, time, time, integer, integer, text, text)
  from public, anon, authenticated;
grant execute on function public.bbb_load_admin_update_job(uuid, text, text, text, text, time, time, integer, integer, text, text)
  to authenticated;

commit;
