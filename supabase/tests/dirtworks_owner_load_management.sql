-- Run with database administration access; all fixtures are rolled back.
begin;
do $$
declare
  owner_id uuid;
  crew uuid := gen_random_uuid();
  property uuid := gen_random_uuid();
  truck uuid := gen_random_uuid();
  equipment uuid := gen_random_uuid();
  log_id uuid := gen_random_uuid();
  test_pid text;
  values_json jsonb;
  version text;
  rejected boolean := false;
begin
  select user_id into strict owner_id from public.bbb_owner_accounts limit 1;
  insert into public.dirtworks_trucks (id, truck_number, dot_number)
    values (truck, 'Owner-test-' || truck::text, 'Test DOT');
  insert into public.dirtworks_equipment_items (id, category, name, brand, model, serial_number)
    values (equipment, 'Equipment', 'Test equipment', 'Test brand', 'Test model', 'Test serial');
  insert into public.dirtworks_crew (id, first_name, last_name, category, company, truck_id, equipment_item_id)
    values (crew, 'Dashboard', 'Test', 'Operator', 'Dirtworks', truck, equipment);
  select value::text into strict test_pid from generate_series(999999, 900000, -1) value
    where not exists (select 1 from public.dirtworks_properties where pid = value::text) limit 1;
  insert into public.dirtworks_properties (id, pid, name, owner, phone, email, address, status)
    values (property, test_pid, 'Test property', 'Test owner', 'Test', '', 'Test address', 'Active');
  values_json := jsonb_build_object('crew_id', crew, 'kind', 'Operator', 'details', 'Test operator entry');
  perform set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
  execute 'set local role authenticated';
  begin
    perform public.bbb_owner_load_records();
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Non-owner could read raw owner logs'; end if;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  execute 'set local role authenticated';
  perform public.bbb_owner_save_load(log_id, null, values_json, 'Test addition');
  execute 'reset role';
  if not exists (select 1 from public.dirtworks_crew_logs where id = log_id
      and truck_number = 'Owner-test-' || truck::text and equipment_type = 'Test equipment'
      and equipment_brand = 'Test brand' and equipment_serial = 'Test serial') then
    raise exception 'Operator addition omitted resource snapshots';
  end if;
  update public.dirtworks_crew_logs set pickup_property_id = property, pickup_pid = test_pid,
    pickup_name = 'Original snapshot', pickup_address = 'Original address' where id = log_id;
  execute 'set local role authenticated';
  select record->>'edit_version' into strict version
    from public.bbb_owner_load_records() record where record->>'id' = log_id::text;
  perform public.bbb_owner_save_load(log_id, version,
    values_json || '{"details":"Corrected operator entry"}'::jsonb, 'Test correction');
  rejected := false;
  begin
    perform public.bbb_owner_save_load(log_id, version, values_json, 'Stale correction');
  exception when serialization_failure then rejected := true;
  end;
  if not rejected then raise exception 'Stale operator correction was accepted'; end if;
  execute 'reset role';
  if not exists (select 1 from public.dirtworks_crew_logs where id = log_id
      and details = 'Corrected operator entry' and pickup_name = 'Original snapshot'
      and pickup_address = 'Original address' and equipment_serial = 'Test serial') then
    raise exception 'Operator correction erased historical snapshots';
  end if;
  if (select count(*) from public.bbb_load_changes where record_id = log_id) <> 2 then
    raise exception 'Log audit history is incomplete';
  end if;
end;
$$;
rollback;
