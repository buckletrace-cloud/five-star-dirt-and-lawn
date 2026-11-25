-- Run with database administration access; all fixtures are rolled back.
begin;
do $$
declare
  owner_id uuid;
  other_user uuid := gen_random_uuid();
  crew uuid := gen_random_uuid();
  property uuid := gen_random_uuid();
  load_id uuid := gen_random_uuid();
  test_pid integer;
  values_json jsonb;
  version text;
  original_time timestamptz;
  rejected boolean := false;
begin
  select user_id into strict owner_id from public.bbb_owner_accounts limit 1;
  insert into auth.users (id, email) values (other_user, other_user::text || '@test.invalid');
  insert into public.five_star_crew (id, first_name, last_name, position)
    values (crew, 'Dashboard', 'Test', 'Truck Driver');
  select value into strict test_pid from generate_series(999999, 900000, -1) value
    where not exists (select 1 from public.five_star_lawn_properties where pid = value) limit 1;
  insert into public.five_star_lawn_properties (id, pid, owner_name, phone, address, property_type)
    values (property, test_pid, 'Dashboard test', 'Test', 'Test address', 'Haul');
  values_json := jsonb_build_object('crew_id', crew, 'pickup_property_id', property, 'property_id', property,
    'pickup_at', now(), 'dropoff_at', now() + interval '1 hour', 'resource', 'Test material',
    'truck_number', 'Test truck', 'dot_number', 'Test DOT');
  perform set_config('request.jwt.claim.sub', other_user::text, true);
  execute 'set local role authenticated';
  begin
    perform public.bbb_owner_save_load(load_id, null, values_json, 'Test');
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Non-owner could correct loads'; end if;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  execute 'set local role authenticated';
  perform public.bbb_owner_save_load(load_id, null, values_json, 'Test addition');
  select record->>'edit_version' into strict version
    from public.bbb_owner_load_records() record where record->>'id' = load_id::text;
  execute 'reset role';
  select created_at into strict original_time from public.five_star_loads where id = load_id;
  execute 'set local role authenticated';
  perform public.bbb_owner_save_load(load_id, version,
    values_json || '{"resource":"Corrected test material"}'::jsonb, 'Test correction');
  rejected := false;
  begin
    perform public.bbb_owner_save_load(load_id, version, values_json, 'Stale correction');
  exception when serialization_failure then rejected := true;
  end;
  if not rejected then raise exception 'Stale load correction was accepted'; end if;
  execute 'reset role';
  if not exists (select 1 from public.five_star_loads where id = load_id and crew_id = crew
      and created_at = original_time and resource = 'Corrected test material') then
    raise exception 'Correction changed original identity/date or failed to save';
  end if;
  if (select count(*) from public.bbb_load_changes where record_id = load_id
      and after_values->>'id' = load_id::text) <> 2 then
    raise exception 'Load audit history is incomplete';
  end if;
  if has_table_privilege('authenticated', 'public.bbb_load_changes', 'UPDATE') then
    raise exception 'Load audit history is mutable';
  end if;
end;
$$;
rollback;
