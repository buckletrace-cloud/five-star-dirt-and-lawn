-- Run with database administration access; all fixtures are rolled back.
begin;
do $$
declare
  crew_user uuid := gen_random_uuid();
  owner_user uuid := gen_random_uuid();
  profile uuid := gen_random_uuid();
  rejected boolean := false;
begin
  insert into auth.users (id, email) values
    (crew_user, crew_user::text || '@test.invalid'),
    (owner_user, owner_user::text || '@test.invalid');
  insert into public.bbb_owners (user_id) values (owner_user);
  insert into public.five_star_crew (id, first_name, last_name, position, allowed_sections)
    values (profile, 'Test', 'Foreman', 'Lawn Care', array['Crew']);
  insert into public.five_star_crew_accounts (profile_id, user_id, username, login_email, pin_salt, pin_hash)
    values (profile, crew_user, left(replace(crew_user::text, '-', ''), 32),
      crew_user::text || '@test.invalid', 'test', 'test');
  update public.five_star_crew set position = 'Foreman' where id = profile;
  if not exists (select 1 from public.five_star_admins where user_id = crew_user) then
    raise exception 'Foreman promotion did not grant company management';
  end if;
  update public.five_star_crew set position = 'Lawn Care' where id = profile;
  if exists (select 1 from public.five_star_admins where user_id = crew_user) then
    raise exception 'Foreman demotion did not revoke the managed grant';
  end if;
  insert into public.five_star_admins (user_id) values (crew_user);
  update public.five_star_crew set position = 'Foreman' where id = profile;
  update public.five_star_crew set position = 'Lawn Care' where id = profile;
  if not exists (select 1 from public.five_star_admins where user_id = crew_user) then
    raise exception 'Demotion removed an independently assigned admin grant';
  end if;
  delete from public.five_star_admins where user_id = crew_user;
  perform set_config('request.jwt.claim.sub', crew_user::text, true);
  execute 'set local role authenticated';
  begin
    update public.five_star_crew set position = 'Foreman' where id = profile;
  exception when raise_exception then
    if sqlerrm not like 'Only a Five Star manager%' then raise; end if;
    rejected := true;
  end;
  if not rejected then raise exception 'Crew was able to self-promote to Foreman'; end if;
  if exists (select 1 from public.bbb_owners) then raise exception 'Crew can read BBB owner identities'; end if;
  if has_table_privilege('authenticated', 'public.bbb_owners', 'INSERT')
     or has_function_privilege('authenticated', 'public.five_star_sync_foreman(uuid)', 'EXECUTE') then
    raise exception 'Crew can grant privileged roles directly';
  end if;
  execute 'reset role';
  rejected := false;
  begin
    update public.five_star_crew_accounts set user_id = owner_user where profile_id = profile;
  exception when raise_exception then
    if sqlerrm <> 'BBB owner accounts cannot be linked to crew PIN accounts' then raise; end if;
    rejected := true;
  end;
  if not rejected then raise exception 'Owner account was allowed to use a crew PIN'; end if;
  update public.five_star_crew set position = 'Foreman' where id = profile;
  delete from public.five_star_crew_accounts where profile_id = profile;
  if exists (select 1 from public.five_star_admins where user_id = crew_user) then
    raise exception 'Removing a foreman login left its grant behind';
  end if;
end;
$$;
rollback;
