-- Run with database administration access after bbb_load_companies.sql; fixtures are rolled back.
begin;
do $$
declare
  owner_user uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  v_company_id uuid := gen_random_uuid();
  rejected boolean := false;
begin
  insert into auth.users (id, email) values
    (owner_user, owner_user::text || '@test.invalid'),
    (other_user, other_user::text || '@test.invalid');
  insert into public.bbb_owners (user_id) values (owner_user);

  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  execute 'set local role authenticated';
  insert into public.bbb_load_companies (id, name, contact_person, notes)
    values (v_company_id, 'Test Company', 'Contact', 'Notes');
  insert into public.bbb_load_crew (company_id, first_name, last_name)
    values (v_company_id, 'Test', 'Driver');
  update public.bbb_load_companies set name = 'Updated Company' where id = v_company_id;
  if not exists (select 1 from public.bbb_load_companies where id = v_company_id and name = 'Updated Company')
     or not exists (select 1 from public.bbb_load_crew where company_id = v_company_id) then
    raise exception 'Owner could not create or update company and crew';
  end if;
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', other_user::text, true);
  execute 'set local role authenticated';
  if exists (select 1 from public.bbb_load_companies)
     or exists (select 1 from public.bbb_load_crew) then
    raise exception 'Non-owner can read company or crew records';
  end if;
  begin
    insert into public.bbb_load_companies (name) values ('Unauthorized');
  exception when insufficient_privilege then
    rejected := true;
  end;
  if not rejected then raise exception 'Non-owner can create companies'; end if;
  execute 'reset role';
end;
$$;
rollback;
