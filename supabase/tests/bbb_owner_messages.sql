-- Run with database administration access after bbb_owner_messages.sql; fixtures are rolled back.
begin;
do $$
declare
  owner_user uuid := gen_random_uuid();
  other_user uuid := gen_random_uuid();
  message_id uuid;
  changed integer;
begin
  insert into auth.users (id, email) values
    (owner_user, owner_user::text || '@test.invalid'),
    (other_user, other_user::text || '@test.invalid');
  insert into public.bbb_owners (user_id) values (owner_user);

  execute 'set local role anon';
  insert into public.bbb_owner_messages (name, email, body)
    values ('Public visitor', owner_user::text || '@test.invalid', 'Please contact me');
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', owner_user::text, true);
  execute 'set local role authenticated';
  select id into message_id from public.bbb_owner_messages where email = owner_user::text || '@test.invalid';
  if not exists (select 1 from public.bbb_owner_messages where id = message_id) then
    raise exception 'BBB owner cannot read contact messages';
  end if;
  update public.bbb_owner_messages set is_read = true where id = message_id;
  execute 'reset role';

  perform set_config('request.jwt.claim.sub', other_user::text, true);
  execute 'set local role authenticated';
  if exists (select 1 from public.bbb_owner_messages where id = message_id) then
    raise exception 'Non-owner can read BBB owner messages';
  end if;
  update public.bbb_owner_messages set is_read = false where id = message_id;
  get diagnostics changed = row_count;
  if changed <> 0 then raise exception 'Non-owner can update BBB owner messages'; end if;
  execute 'reset role';
end;
$$;
rollback;
