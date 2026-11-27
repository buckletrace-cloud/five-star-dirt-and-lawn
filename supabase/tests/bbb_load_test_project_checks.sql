-- Isolated test project only. This check rolls back its fictional data.
begin;

do $$
begin
  if exists (select 1 from auth.users)
    or exists (select 1 from storage.objects)
    or exists (select 1 from public.bbb_owners)
    or exists (select 1 from public.bbb_load_archive_owner)
    or exists (select 1 from public.bbb_load_companies)
    or exists (select 1 from public.bbb_load_crew)
    or exists (select 1 from public.bbb_load_members)
    or exists (select 1 from public.bbb_load_records)
    or exists (select 1 from public.bbb_load_day_counters)
    or exists (select 1 from public.bbb_load_history_archive_events)
    or exists (select 1 from public.bbb_load_item_archive_events) then
    raise exception 'Test project contains data; stop and inspect before proceeding';
  end if;
end;
$$;

-- Source: supabase/tests/bbb_load_item_archive.sql
-- Run only against an isolated database after the Load Log archive migrations.
do $$
declare
  owner_user uuid := gen_random_uuid();
  other_owner uuid := gen_random_uuid();
  admin_a uuid := gen_random_uuid();
  admin_b uuid := gen_random_uuid();
  driver_a uuid := gen_random_uuid();
  new_driver uuid := gen_random_uuid();
  company_a uuid := gen_random_uuid();
  company_b uuid := gen_random_uuid();
  crew_a uuid := gen_random_uuid();
  crew_b uuid := gen_random_uuid();
  load_a uuid := gen_random_uuid();
  rejected boolean;
begin
  insert into auth.users (id, email) values
    (owner_user, 'owner@test.invalid'), (other_owner, 'other-owner@test.invalid'),
    (admin_a, '61646d696e@login.bbblog.invalid'), (admin_b, 'admin-b@test.invalid'),
    (driver_a, '647269766572@login.bbblog.invalid'), (new_driver, 'new@test.invalid');
  insert into public.bbb_owners (user_id) values (owner_user), (other_owner);
  insert into public.bbb_load_archive_owner (user_id) values (owner_user);
  insert into public.bbb_load_companies (id, name) values (company_a, 'A'), (company_b, 'B');
  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  insert into public.bbb_load_crew (id, company_id, first_name, last_name) values
    (crew_a, company_a, 'Driver', 'A'), (crew_b, company_b, 'Driver', 'B');

  execute 'set local role service_role';
  rejected := false;
  begin insert into public.bbb_load_members(user_id, company_id, role, crew_id)
    values (admin_a, company_a, 'admin', null);
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'Service role can bypass provisioning RPC'; end if;
  perform public.bbb_load_provision_member(owner_user, admin_a, company_a, 'admin', null);
  perform public.bbb_load_provision_member(owner_user, admin_b, company_b, 'admin', null);
  perform public.bbb_load_provision_member(admin_a, driver_a, company_a, 'driver', crew_a);
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', driver_a::text, true);
  execute 'set local role authenticated';
  if public.bbb_load_submit(load_a, company_a, crew_a, '2026-01-01', 'PID',
      'Pickup', 'Drop-off', '08:00', '09:00', 'Gravel') <> 1 then
    raise exception 'Driver could not submit';
  end if;
  if exists (select 1 from public.bbb_load_records) then raise exception 'Driver can read history'; end if;
  rejected := false;
  begin perform public.bbb_load_submit_before_item_archive(gen_random_uuid(), company_a, crew_a, '2026-01-01',
    'PID', 'Pickup', 'Drop-off', '08:00', '09:00', 'Gravel');
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'Driver can bypass archive-aware submit'; end if;
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', admin_a::text, true);
  execute 'set local role authenticated';
  if (select count(*) from public.bbb_load_records) <> 1 then raise exception 'Admin cannot read history'; end if;
  if (select count(*) from public.bbb_load_list_members(company_a)) <> 1
    or not exists (select 1 from public.bbb_load_list_members(company_a)
      where user_id = driver_a and username = 'driver') then
    raise exception 'Company admin cannot list only their own drivers';
  end if;
  if exists (select 1 from public.bbb_load_companies where id = company_b) then
    raise exception 'Admin can read another company';
  end if;
  rejected := false;
  begin perform public.bbb_load_set_item_archived('crew', crew_b, true);
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'Admin archived another company crew'; end if;
  rejected := false;
  begin perform public.bbb_load_set_item_archived('user', admin_a, true);
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'Admin archived an admin'; end if;
  rejected := false;
  begin perform public.bbb_load_set_history_archived(load_a, true);
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'Admin archived history'; end if;
  perform public.bbb_load_set_item_archived('user', driver_a, true);
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', driver_a::text, true);
  execute 'set local role authenticated';
  if exists (select 1 from public.bbb_load_members) or exists (select 1 from public.bbb_load_companies) then
    raise exception 'Archived driver retains access';
  end if;
  rejected := false;
  begin perform public.bbb_load_submit(gen_random_uuid(), company_a, crew_a, '2026-01-01', 'PID',
    'Pickup', 'Drop-off', '08:00', '09:00', 'Gravel');
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'Archived driver can submit'; end if;
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  execute 'set local role authenticated';
  perform public.bbb_load_set_item_archived('crew', crew_a, true);
  perform public.bbb_load_set_item_archived('crew', crew_a, false);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', driver_a::text, true);
  execute 'set local role authenticated';
  if exists (select 1 from public.bbb_load_members) then raise exception 'Crew restore reactivated archived user'; end if;
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  execute 'set local role authenticated';
  perform public.bbb_load_set_item_archived('user', driver_a, false);
  perform public.bbb_load_set_history_archived(load_a, true);
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', admin_a::text, true);
  execute 'set local role authenticated';
  if exists (select 1 from public.bbb_load_records) then raise exception 'Admin can read archived history'; end if;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', other_owner::text, true);
  execute 'set local role authenticated';
  if exists (select 1 from public.bbb_load_records where id = load_a) then
    raise exception 'Non-designated owner can read archived history';
  end if;
  rejected := false;
  begin perform public.bbb_load_set_history_archived(load_a, false);
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'Non-designated owner restored history'; end if;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  execute 'set local role authenticated';
  perform public.bbb_load_set_history_archived(load_a, false);
  perform public.bbb_load_set_item_archived('company', company_a, true);
  execute 'reset role';

  execute 'set local role service_role';
  rejected := false;
  begin perform public.bbb_load_provision_member(admin_a, new_driver, company_a, 'driver', crew_a);
  exception when insufficient_privilege or invalid_parameter_value then rejected := true; end;
  if not rejected then raise exception 'Archived company provisioned a driver'; end if;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', admin_a::text, true);
  execute 'set local role authenticated';
  if exists (select 1 from public.bbb_load_records) then raise exception 'Archived company admin retains history'; end if;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  execute 'set local role authenticated';
  perform public.bbb_load_set_item_archived('company', company_a, false);
  if (select count(*) from public.bbb_load_records where id = load_a) <> 1 then
    raise exception 'Archived company lost history';
  end if;
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', driver_a::text, true);
  execute 'set local role authenticated';
  if not exists (select 1 from public.bbb_load_members) then raise exception 'Company restore did not reactivate driver'; end if;
  execute 'reset role';
end;
$$;

rollback;
