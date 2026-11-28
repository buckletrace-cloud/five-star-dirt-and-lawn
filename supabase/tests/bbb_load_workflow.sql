-- Run with database administration access after bbb_load_workflow.sql. Fixtures are rolled back.
begin;
do $$
declare
  owner_user uuid := gen_random_uuid();
  admin_a uuid := gen_random_uuid();
  admin_b uuid := gen_random_uuid();
  driver_a uuid := gen_random_uuid();
  company_a uuid := gen_random_uuid();
  company_b uuid := gen_random_uuid();
  crew_a uuid := gen_random_uuid();
  crew_b uuid := gen_random_uuid();
  first_request uuid := gen_random_uuid();
  request_id uuid;
  n integer;
  rejected boolean;
begin
  insert into auth.users (id, email) values
    (owner_user, owner_user::text || '@test.invalid'),
    (admin_a, admin_a::text || '@test.invalid'),
    (admin_b, admin_b::text || '@test.invalid'),
    (driver_a, driver_a::text || '@test.invalid');
  insert into public.bbb_owners (user_id) values (owner_user);
  insert into public.bbb_load_companies (id, name) values (company_a, 'Company A'), (company_b, 'Company B');
  insert into public.bbb_load_crew (id, company_id, first_name, last_name) values
    (crew_a, company_a, 'Driver', 'A'), (crew_b, company_b, 'Driver', 'B');
  insert into public.bbb_load_members (user_id, company_id, role, crew_id) values
    (admin_a, company_a, 'admin', null), (admin_b, company_b, 'admin', crew_b),
    (driver_a, company_a, 'driver', crew_a);

  perform set_config('request.jwt.claim.sub', driver_a::text, true);
  execute 'set local role authenticated';
  for i in 1..11 loop
    request_id := case when i = 1 then first_request else gen_random_uuid() end;
    n := public.bbb_load_submit(request_id, company_a, crew_a, '2026-01-01', 'Ab!2345678',
      '08:00', '09:00', 'Gravel');
    if n <> i then raise exception 'Expected load %, got %', i, n; end if;
  end loop;
  n := public.bbb_load_submit(first_request, company_a, crew_a, '2026-01-01', 'Ab!2345678',
    '08:00', '09:00', 'Gravel');
  if n <> 1 then raise exception 'Retry did not return original load number'; end if;
  n := public.bbb_load_submit(gen_random_uuid(), company_a, crew_a, '2026-01-02', 'x',
    '08:00', '09:00', 'Gravel', '555-0100');
  if n <> 1 then raise exception 'Next day did not start at load 1'; end if;
  if (select count(*) from public.bbb_load_records) <> 12 then
    raise exception 'Driver cannot read own loads';
  end if;
  rejected := false;
  begin
    perform public.bbb_load_submit(gen_random_uuid(), company_b, crew_b, '2026-01-01', 'x',
      '08:00', '09:00', 'Gravel');
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'Driver could submit for another company'; end if;
  rejected := false;
  begin
    perform public.bbb_load_submit(gen_random_uuid(), company_a, crew_a, '2026-01-01', '12345678901',
      '08:00', '09:00', 'Gravel');
  exception when invalid_parameter_value then rejected := true; end;
  if not rejected then raise exception 'PID longer than 10 characters accepted'; end if;
  rejected := false;
  begin
    perform public.bbb_load_submit(gen_random_uuid(), company_a, crew_a, '2026-01-01', 'x',
      '08:00', '09:00', 'Gravel', repeat('5', 51));
  exception when invalid_parameter_value then rejected := true; end;
  if not rejected then raise exception 'Cell longer than 50 characters accepted'; end if;
  rejected := false;
  begin
    perform public.bbb_load_submit(first_request, company_a, crew_a, '2026-01-01', 'different',
      '08:00', '09:00', 'Gravel');
  exception when invalid_parameter_value then rejected := true; end;
  if not rejected then raise exception 'Modified retry accepted'; end if;
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', admin_a::text, true);
  execute 'set local role authenticated';
  if (select count(*) from public.bbb_load_records) <> 12 then raise exception 'Company admin cannot read own history'; end if;
  insert into public.bbb_load_materials (company_id, name) values (company_a, 'Gravel');
  insert into public.bbb_load_cells (company_id, cell) values (company_a, '555-0100');
  insert into public.bbb_load_pids (company_id, pid) values (company_a, 'PID-1');
  rejected := false;
  begin
    insert into public.bbb_load_materials (company_id, name) values (company_a, 'Gravel');
  exception when unique_violation then rejected := true; end;
  if not rejected then raise exception 'Duplicate material accepted'; end if;
  update public.bbb_load_materials set name = 'Pea Gravel' where company_id = company_a and name = 'Gravel';
  if not found then raise exception 'Company admin cannot rename a material'; end if;
  insert into public.bbb_load_cells (company_id, cell) values (company_a, '555-0199');
  delete from public.bbb_load_cells where company_id = company_a and cell = '555-0199';
  if not found then raise exception 'Company admin cannot delete a cell'; end if;
  update public.bbb_load_crew set truck_number = '42', role = 'admin' where id = crew_a;
  if not found then raise exception 'Company admin cannot edit a crew profile'; end if;
  update public.bbb_load_crew set role = 'driver' where id = crew_a;
  if (select count(*) from public.bbb_load_members where company_id = company_a) <> 2 then
    raise exception 'Company admin cannot see own company logins';
  end if;
  if (select cell from public.bbb_load_records where load_date = '2026-01-02') is distinct from '555-0100' then
    raise exception 'Cell number was not recorded with the load';
  end if;
  if exists (select 1 from public.bbb_load_records where load_date = '2026-01-01' and cell is not null) then
    raise exception 'Loads submitted without a cell should store null';
  end if;
  if exists (select 1 from public.bbb_load_companies where id = company_b)
     or exists (select 1 from public.bbb_load_crew where id = crew_b) then
    raise exception 'Company admin can see another company';
  end if;
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', driver_a::text, true);
  execute 'set local role authenticated';
  if (select count(*) from public.bbb_load_materials) <> 1
     or (select count(*) from public.bbb_load_cells) <> 1
     or (select count(*) from public.bbb_load_pids) <> 1 then
    raise exception 'Driver cannot read own company materials, cells, and PIDs';
  end if;
  rejected := false;
  begin
    insert into public.bbb_load_materials (company_id, name) values (company_a, 'Sand');
  exception when insufficient_privilege then rejected := true; end;
  if not rejected then raise exception 'Driver could add a material'; end if;
  delete from public.bbb_load_materials where company_id = company_a;
  if found then raise exception 'Driver could delete a material'; end if;
  update public.bbb_load_crew set truck_number = '99' where id = crew_a;
  if found then raise exception 'Driver could edit a crew profile'; end if;
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', admin_b::text, true);
  execute 'set local role authenticated';
  if exists (select 1 from public.bbb_load_records) then raise exception 'Company admin can see another company history'; end if;
  if exists (select 1 from public.bbb_load_materials) or exists (select 1 from public.bbb_load_cells) then
    raise exception 'Company admin can see another company materials or cells';
  end if;
  if exists (select 1 from public.bbb_load_members where company_id = company_a) then
    raise exception 'Company admin can see another company logins';
  end if;
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  execute 'set local role authenticated';
  n := public.bbb_load_submit(gen_random_uuid(), company_b, crew_b, '2026-01-01', 'x',
    '08:00', '09:00', 'Gravel');
  if n <> 1 or (select count(*) from public.bbb_load_records) <> 13 then
    raise exception 'Owner cannot manage both companies';
  end if;
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', driver_a::text, true);
  execute 'set local role authenticated';
  if (select count(*) from public.bbb_load_records) <> 12
     or exists (select 1 from public.bbb_load_records where company_id = company_b) then
    raise exception 'Driver can read another driver''s loads';
  end if;
  execute 'reset role';
end;
$$;
rollback;
