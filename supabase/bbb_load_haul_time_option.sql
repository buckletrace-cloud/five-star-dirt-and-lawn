-- Apply in the Five Star project after bbb_load_pid_forms.sql. Safe to re-run.
--
-- Haul time (drop-off time − pick-up time) is now a form option like the others. Each PID turns it on
-- per job type with the "haul_time" field; it isn't something the driver types, so Log Load
-- ignores it. Haul time only counts toward totals for loads whose PID and job type have it turned on
-- (it needs Pick-up Time and Drop-off Time on that form too). Existing PIDs start with it off.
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
                  ('weight_in', 'weight_out', 'pickup_location', 'dropoff_location', 'pickup_time', 'dropoff_time', 'haul_time'))
               from pg_catalog.jsonb_array_elements(v -> 'fields') f) is not false)
        from pg_catalog.jsonb_each(settings) e(k, v)),
    false);
$$;

-- Same totals as before, but haul time only counts where the PID's form for that job type has it on.
create or replace function public.bbb_load_pid_totals(p_company_id uuid, p_from date default null, p_to date default null)
returns table (pid text, loads bigint, weighed_loads bigint, drivers bigint,
  weight_in_lbs bigint, weight_out_lbs bigint, weight_moved_lbs bigint, timed_loads bigint, haul_minutes bigint)
language sql stable security invoker set search_path = '' as $$
  select r.pid, count(*), count(r.weight_moved_lbs), count(distinct r.crew_id),
    coalesce(sum(r.weight_in_lbs), 0), coalesce(sum(r.weight_out_lbs), 0), coalesce(sum(r.weight_moved_lbs), 0),
    count(h.minutes), coalesce(sum(h.minutes), 0)
  from public.bbb_load_records r
  left join public.bbb_load_pids p on p.company_id = r.company_id and p.pid = r.pid
  cross join lateral (select case when coalesce(p.job_settings -> r.job_type -> 'fields' ? 'haul_time', false)
    then public.bbb_load_haul_minutes(r.pickup_time, r.dropoff_time) end as minutes) h
  where r.company_id = p_company_id
    and (p_from is null or r.load_date >= p_from) and (p_to is null or r.load_date <= p_to)
  group by r.pid order by r.pid;
$$;
revoke all on function public.bbb_load_pid_totals(uuid, date, date) from public, anon;
grant execute on function public.bbb_load_pid_totals(uuid, date, date) to authenticated;

commit;
