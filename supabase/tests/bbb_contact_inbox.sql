-- Run against a local test database with administration access after both migrations.
-- All synthetic users and data are rolled back.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  other_id uuid := gen_random_uuid();
  message_id uuid;
  customer_id uuid;
  visitor_email text := 'visitor-' || gen_random_uuid()::text || '@test.invalid';
  rejected boolean;
  affected integer;
  field_name text;
  bad record;
  n integer;
begin
  insert into auth.users (id, email) values
    (owner_id, owner_id::text || '@test.invalid'),
    (other_id, other_id::text || '@test.invalid');
  insert into public.bbb_owners (user_id) values (owner_id);

  if has_table_privilege('anon', 'public.bbb_contact_messages', 'SELECT')
      or has_table_privilege('anon', 'public.bbb_contact_messages', 'UPDATE')
      or has_table_privilege('anon', 'public.bbb_customers', 'SELECT')
      or has_table_privilege('anon', 'public.bbb_contact_attempt_budget', 'SELECT')
      or has_table_privilege('authenticated', 'public.bbb_contact_messages', 'DELETE')
      or has_table_privilege('authenticated', 'public.bbb_customers', 'INSERT,UPDATE,DELETE') then
    raise exception 'Unexpected table privilege';
  end if;
  for field_name in select unnest(array['id', 'created_at', 'is_read', 'company_name', 'name', 'phone', 'email', 'subject', 'body']) loop
    if has_column_privilege('anon', 'public.bbb_contact_messages', field_name, 'INSERT')
        or has_column_privilege('authenticated', 'public.bbb_contact_messages', field_name, 'INSERT') then
      raise exception 'Unexpected insert privilege on %', field_name;
    end if;
  end loop;
  for field_name in select unnest(array['id', 'company_name', 'name', 'phone', 'email', 'subject', 'body', 'created_at']) loop
    if has_column_privilege('authenticated', 'public.bbb_contact_messages', field_name, 'UPDATE') then
      raise exception 'Unexpected update privilege on %', field_name;
    end if;
  end loop;

  perform set_config('request.jwt.claim.sub', '', true);
  execute 'set local role anon';
  rejected := false;
  begin
    perform public.bbb_contact_reserve_attempt();
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Visitor can alter the contact rate limit'; end if;
  execute 'reset role';
  execute 'set local role authenticated';
  rejected := false;
  begin
    perform public.bbb_contact_reserve_attempt();
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Authenticated user can alter the contact rate limit'; end if;
  execute 'reset role';
  execute 'set local role service_role';
  for n in 1..120 loop
    if not public.bbb_contact_reserve_attempt() then raise exception 'Budget rejected request % too early', n; end if;
  end loop;
  if public.bbb_contact_reserve_attempt() then raise exception 'Budget accepted request 121'; end if;
  execute 'reset role';
  update public.bbb_contact_attempt_budget set window_started_at = clock_timestamp() - interval '11 minutes';
  execute 'set local role service_role';
  if not public.bbb_contact_reserve_attempt() then raise exception 'Budget did not reset after the window'; end if;
  insert into public.bbb_contact_messages (company_name, name, phone, email, subject, body)
    values ('Test Company', 'Test Visitor', '(555) 123-4567', visitor_email,
      'Test subject', repeat('word ', 249) || 'word');

  execute 'reset role';
  execute 'set local role anon';
  -- Neither direct insert nor a table read is available to visitors.
  rejected := false;
  begin
    insert into public.bbb_contact_messages (company_name, name, phone, email, subject, body)
      values ('Test', 'Visitor', '(555) 123-4567', visitor_email, 'Test', 'Test');
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Anonymous direct insert was allowed'; end if;
  rejected := false;
  begin
    perform count(*) from public.bbb_contact_messages;
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Anonymous inbox read was allowed'; end if;
  rejected := false;
  begin
    perform count(*) from public.bbb_customers;
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Anonymous customer read was allowed'; end if;
  rejected := false;
  begin
    insert into public.bbb_contact_messages (company_name, name, phone, email, subject, body)
      values ('Test', 'Visitor', '(555) 123-4567', visitor_email, 'Test', 'Test')
      returning id into message_id;
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Anonymous INSERT RETURNING was allowed'; end if;
  rejected := false;
  begin
    perform public.bbb_create_customer_from_message(gen_random_uuid());
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Anonymous customer creation was allowed'; end if;

  for field_name in select unnest(array['id', 'created_at', 'is_read']) loop
    rejected := false;
    begin
      execute format(
        'insert into public.bbb_contact_messages (company_name, name, phone, email, subject, body, %I) values ($1,$2,$3,$4,$5,$6,default)',
        field_name) using 'Test', 'Visitor', '(555) 123-4567', visitor_email, 'Test', 'Test';
    exception when insufficient_privilege then rejected := true;
    end;
    if not rejected then raise exception 'Anonymous insert of % was allowed', field_name; end if;
  end loop;

  execute 'reset role';
  execute 'set local role service_role';
  for bad in
    select * from (values
      (null::text, 'Visitor', '(555) 123-4567', 'test@example.invalid', 'Subject', 'Body'),
      (E'\t\n', 'Visitor', '(555) 123-4567', 'test@example.invalid', 'Subject', 'Body'),
      ('Company', '  ', '(555) 123-4567', 'test@example.invalid', 'Subject', 'Body'),
      ('Company', 'Visitor', '5551234567', 'test@example.invalid', 'Subject', 'Body'),
      ('Company', 'Visitor', '(555) 123-456', 'test@example.invalid', 'Subject', 'Body'),
      ('Company', 'Visitor', '(555) 123-4567', 'bad@@example.invalid', 'Subject', 'Body'),
      ('Company', 'Visitor', '(555) 123-4567', 'test@example', 'Subject', 'Body'),
      ('Company', 'Visitor', '(555) 123-4567', 'test@example.invalid', E'\n\t', 'Body'),
      ('Company', 'Visitor', '(555) 123-4567', 'test@example.invalid', 'Subject', E' \n\t'),
      ('Company', 'Visitor', '(555) 123-4567', 'test@example.invalid', 'Subject', repeat('word ', 250) || 'word'),
      ('Company', 'Visitor', '(555) 123-4567', 'test@example.invalid', repeat('s', 201), 'Body')
    ) as cases(company_name, name, phone, email, subject, body)
  loop
    rejected := false;
    begin
      insert into public.bbb_contact_messages (company_name, name, phone, email, subject, body)
        values (bad.company_name, bad.name, bad.phone, bad.email, bad.subject, bad.body);
    exception when check_violation or not_null_violation then rejected := true;
    end;
    if not rejected then raise exception 'Invalid contact input was accepted: %', row_to_json(bad); end if;
  end loop;

  execute 'reset role';
  select id into strict message_id from public.bbb_contact_messages where email = visitor_email;
  perform set_config('request.jwt.claim.sub', other_id::text, true);
  execute 'set local role authenticated';
  rejected := false;
  begin
    insert into public.bbb_contact_messages (company_name, name, phone, email, subject, body)
      values ('Other Company', 'Other Visitor', '(555) 234-5678', 'other@test.invalid', 'Hello', 'Hello');
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Authenticated direct insert was allowed'; end if;
  if exists (select 1 from public.bbb_contact_messages)
      or exists (select 1 from public.bbb_customers) then
    raise exception 'Non-owner can read inbox or customers';
  end if;
  update public.bbb_contact_messages set is_read = true where id = message_id;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Non-owner marked a message read'; end if;
  rejected := false;
  begin
    perform public.bbb_create_customer_from_message(message_id);
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Non-owner created a customer'; end if;
  rejected := false;
  begin
    insert into public.bbb_contact_messages (company_name, name, phone, email, subject, body, is_read)
      values ('Test', 'Visitor', '(555) 123-4567', visitor_email, 'Test', 'Test', true);
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Authenticated visitor set is_read on insert'; end if;

  execute 'reset role';
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  execute 'set local role authenticated';
  if not exists (select 1 from public.bbb_contact_messages where id = message_id and not is_read) then
    raise exception 'Owner cannot see the submitted unread message';
  end if;
  update public.bbb_contact_messages set is_read = true where id = message_id;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Owner could not mark the message read'; end if;
  rejected := false;
  begin
    update public.bbb_contact_messages set body = 'Altered' where id = message_id;
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Owner could alter message data'; end if;
  rejected := false;
  begin
    insert into public.bbb_customers (source_message_id, company_name, name, phone, email)
      values (message_id, 'Test', 'Visitor', '(555) 123-4567', visitor_email);
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Owner could insert customer directly'; end if;
  customer_id := public.bbb_create_customer_from_message(message_id);
  if not exists (
    select 1 from public.bbb_customers c join public.bbb_contact_messages m on m.id = c.source_message_id
    where c.id = customer_id and m.id = message_id and c.company_name = m.company_name
      and c.name = m.name and c.phone = m.phone and c.email = m.email
  ) then raise exception 'Customer was not correctly copied from message'; end if;
  rejected := false;
  begin
    perform public.bbb_create_customer_from_message(message_id);
  exception when unique_violation then rejected := true;
  end;
  if not rejected then raise exception 'Duplicate customer was accepted'; end if;
  rejected := false;
  begin
    perform public.bbb_create_customer_from_message(gen_random_uuid());
  exception when no_data_found then rejected := true;
  end;
  if not rejected then raise exception 'Missing message was accepted'; end if;

  execute 'reset role';
  perform set_config('request.jwt.claim.sub', other_id::text, true);
  execute 'set local role authenticated';
  if exists (select 1 from public.bbb_customers) then
    raise exception 'Non-owner can read created customers';
  end if;
  execute 'reset role';
  delete from public.bbb_owners where user_id = owner_id;
  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  execute 'set local role authenticated';
  if exists (select 1 from public.bbb_contact_messages) or exists (select 1 from public.bbb_customers) then
    raise exception 'Former owner retains read access';
  end if;
  rejected := false;
  begin
    perform public.bbb_create_customer_from_message(message_id);
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Former owner retains customer creation access'; end if;
  execute 'reset role';
end;
$$;
rollback;
