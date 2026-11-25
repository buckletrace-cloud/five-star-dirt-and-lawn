-- Run with database administration access; all fixtures are rolled back.
begin;
do $$
declare
  crew_user uuid := gen_random_uuid();
  owner_user uuid := gen_random_uuid();
  profile uuid := gen_random_uuid();
  rejected boolean := false;
  changed integer;
begin
  insert into auth.users (id, email) values
    (crew_user, crew_user::text || '@test.invalid'),
    (owner_user, owner_user::text || '@test.invalid');
  insert into public.bbb_owner_accounts (owner_user_id, user_id) values (gen_random_uuid(), owner_user);
  insert into public.dirtworks_crew (id, first_name, last_name, category, company)
    values (profile, 'Test', 'Foreman', 'Operator', 'Dirtworks');
  insert into public.dirtworks_crew_accounts (crew_id, user_id) values (profile, crew_user);
  update public.dirtworks_crew set category = 'Foreman' where id = profile;
  if not exists (select 1 from public.dirtworks_foremen where user_id = crew_user)
     or not exists (select 1 from public.dirtworks_property_admins where user_id = crew_user) then
    raise exception 'Foreman promotion did not grant complete company management';
  end if;
  perform public.dirtworks_save_crew_credentials(profile, crew_user, left(replace(crew_user::text, '-', ''), 32), 'test', 'test');
  update public.dirtworks_crew set category = 'Operator' where id = profile;
  if exists (select 1 from public.dirtworks_foremen where user_id = crew_user)
     or exists (select 1 from public.dirtworks_property_admins where user_id = crew_user) then
    raise exception 'Foreman demotion did not revoke its managed grants';
  end if;
  insert into public.dirtworks_foremen (user_id) values (crew_user);
  insert into public.dirtworks_property_admins (user_id) values (crew_user);
  update public.dirtworks_crew set category = 'Foreman' where id = profile;
  update public.dirtworks_crew set category = 'Operator' where id = profile;
  if not exists (select 1 from public.dirtworks_foremen where user_id = crew_user)
     or not exists (select 1 from public.dirtworks_property_admins where user_id = crew_user) then
    raise exception 'Demotion removed independently assigned management grants';
  end if;
  delete from public.dirtworks_foremen where user_id = crew_user;
  delete from public.dirtworks_property_admins where user_id = crew_user;
  perform set_config('request.jwt.claim.sub', crew_user::text, true);
  execute 'set local role authenticated';
  update public.dirtworks_crew set category = 'Foreman' where id = profile;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Crew was able to self-promote to Foreman'; end if;
  if has_table_privilege('authenticated', 'public.bbb_owner_accounts', 'SELECT')
     or has_function_privilege('authenticated', 'public.dirtworks_sync_foreman(uuid)', 'EXECUTE') then
    raise exception 'Crew can access owner mappings or grant management roles';
  end if;
  execute 'reset role';
  begin
    update public.dirtworks_crew_accounts set user_id = owner_user where crew_id = profile;
  exception when raise_exception then
    if sqlerrm <> 'BBB owner accounts cannot be linked to crew PIN accounts' then raise; end if;
    rejected := true;
  end;
  if not rejected then raise exception 'Owner account was allowed to use a crew PIN'; end if;
  update public.dirtworks_crew set category = 'Foreman' where id = profile;
  delete from public.dirtworks_crew_accounts where crew_id = profile;
  if exists (select 1 from public.dirtworks_foremen where user_id = crew_user)
     or exists (select 1 from public.dirtworks_property_admins where user_id = crew_user) then
    raise exception 'Removing a foreman login left its grants behind';
  end if;
end;
$$;
rollback;
