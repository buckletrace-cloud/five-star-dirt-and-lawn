-- Run only in a test database after bbb_owner_customers_standalone.sql. Everything rolls back.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  other_id uuid := gen_random_uuid();
  v_customer_id uuid;
  rejected boolean;
  affected integer;
begin
  insert into auth.users (id, email) values
    (owner_id, owner_id::text || '@test.invalid'),
    (other_id, other_id::text || '@test.invalid');
  insert into public.bbb_owners (user_id) values (owner_id);

  if has_table_privilege('anon', 'public.bbb_owner_customer_records', 'SELECT')
      or has_table_privilege('anon', 'public.bbb_owner_customer_notes', 'SELECT')
      or has_table_privilege('authenticated', 'public.bbb_owner_customer_records', 'DELETE')
      or has_table_privilege('authenticated', 'public.bbb_owner_customer_notes', 'UPDATE,DELETE')
      or has_column_privilege('authenticated', 'public.bbb_owner_customer_records', 'created_at', 'INSERT,UPDATE')
      or has_column_privilege('authenticated', 'public.bbb_owner_customer_notes', 'created_at', 'INSERT') then
    raise exception 'Unexpected customer privilege';
  end if;

  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  execute 'set local role authenticated';
  insert into public.bbb_owner_customer_records (company_name, name, phone, email, status)
    values ('Fictional Company', 'Sample Owner', '(000) 555-0100', 'sample@example.invalid', 'prospect')
    returning id into v_customer_id;
  update public.bbb_owner_customer_records set status = 'customer' where id = v_customer_id;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Owner could not change customer status'; end if;
  insert into public.bbb_owner_customer_notes (customer_id, body)
    values (v_customer_id, repeat('word ', 249) || 'word');
  if not exists (select 1 from public.bbb_owner_customer_notes n where n.customer_id = v_customer_id and n.created_at is not null) then
    raise exception 'Owner could not read timestamped post';
  end if;
  rejected := false;
  begin
    insert into public.bbb_owner_customer_notes (customer_id, body) values (v_customer_id, repeat('word ', 250) || 'word');
  exception when check_violation then rejected := true;
  end;
  if not rejected then raise exception 'Post exceeded 250 words'; end if;
  rejected := false;
  begin
    insert into public.bbb_owner_customer_notes (customer_id, body) values (v_customer_id, E' \n\t');
  exception when check_violation then rejected := true;
  end;
  if not rejected then raise exception 'Blank post accepted'; end if;
  rejected := false;
  begin
    update public.bbb_owner_customer_records set status = 'other' where id = v_customer_id;
  exception when check_violation then rejected := true;
  end;
  if not rejected then raise exception 'Invalid status accepted'; end if;
  rejected := false;
  begin
    insert into public.bbb_owner_customer_records (company_name, email) values ('Fictional', 'invalid');
  exception when check_violation then rejected := true;
  end;
  if not rejected then raise exception 'Invalid email accepted'; end if;
  rejected := false;
  begin
    insert into public.bbb_owner_customer_notes (customer_id, body, created_at) values (v_customer_id, 'Sample', now());
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Owner could supply a post timestamp'; end if;

  execute 'reset role';
  perform set_config('request.jwt.claim.sub', other_id::text, true);
  execute 'set local role authenticated';
  if exists (select 1 from public.bbb_owner_customer_records) or exists (select 1 from public.bbb_owner_customer_notes) then
    raise exception 'Non-owner can read owner data';
  end if;
  update public.bbb_owner_customer_records set status = 'prospect' where id = v_customer_id;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Non-owner can update customers'; end if;
  rejected := false;
  begin
    insert into public.bbb_owner_customer_records (company_name) values ('Other');
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Non-owner can create customers'; end if;
  rejected := false;
  begin
    insert into public.bbb_owner_customer_notes (customer_id, body) values (v_customer_id, 'Other');
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Non-owner can post'; end if;

  execute 'reset role';
  execute 'set local role anon';
  rejected := false;
  begin
    perform count(*) from public.bbb_owner_customer_records;
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Anonymous customer read allowed'; end if;
  rejected := false;
  begin
    perform count(*) from public.bbb_owner_customer_notes;
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Anonymous note read allowed'; end if;
  rejected := false;
  begin
    insert into public.bbb_owner_customer_records (company_name) values ('Anonymous');
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Anonymous customer creation allowed'; end if;
  rejected := false;
  begin
    insert into public.bbb_owner_customer_notes (customer_id, body) values (v_customer_id, 'Anonymous');
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Anonymous posting allowed'; end if;
  execute 'reset role';
end;
$$;
rollback;
