-- Run in a test database after both BBB customer migrations. Everything rolls back.
begin;
do $$
declare
  owner_id uuid := gen_random_uuid();
  other_id uuid := gen_random_uuid();
  v_customer_id uuid;
  message_id uuid;
  from_message_id uuid;
  rejected boolean;
  affected integer;
begin
  insert into auth.users (id, email) values
    (owner_id, owner_id::text || '@test.invalid'),
    (other_id, other_id::text || '@test.invalid');
  insert into public.bbb_owners (user_id) values (owner_id);
  insert into public.bbb_contact_messages (company_name, name, phone, email, subject, body)
    values ('Fictional Message Company', 'Sample Visitor', '(000) 555-0100', 'visitor@example.invalid', 'Sample', 'Sample message')
    returning id into message_id;

  if has_table_privilege('anon', 'public.bbb_customers', 'SELECT')
      or has_table_privilege('anon', 'public.bbb_customer_posts', 'SELECT')
      or has_column_privilege('authenticated', 'public.bbb_customers', 'source_message_id', 'UPDATE')
      or has_column_privilege('authenticated', 'public.bbb_customer_posts', 'created_at', 'INSERT')
      or has_table_privilege('authenticated', 'public.bbb_customer_posts', 'UPDATE,DELETE') then
    raise exception 'Unexpected customer privilege';
  end if;

  perform set_config('request.jwt.claim.sub', owner_id::text, true);
  execute 'set local role authenticated';
  from_message_id := public.bbb_create_customer_from_message(message_id);
  if not exists (select 1 from public.bbb_customers where id = from_message_id and status = 'customer') then
    raise exception 'Message-created record was not classified as a customer';
  end if;
  insert into public.bbb_customers (company_name, name, phone, email, status)
    values ('Fictional Company', 'Sample Owner', '(000) 555-0100', 'sample@example.invalid', 'prospect')
    returning id into v_customer_id;
  update public.bbb_customers set status = 'customer' where id = v_customer_id;
  get diagnostics affected = row_count;
  if affected <> 1 then raise exception 'Owner could not change customer status'; end if;
  insert into public.bbb_customer_posts (customer_id, body)
    values (v_customer_id, repeat('word ', 249) || 'word');
  if not exists (select 1 from public.bbb_customer_posts where customer_id = v_customer_id and created_at is not null) then
    raise exception 'Owner could not read timestamped post';
  end if;
  rejected := false;
  begin
    insert into public.bbb_customer_posts (customer_id, body) values (v_customer_id, repeat('word ', 250) || 'word');
  exception when check_violation then rejected := true;
  end;
  if not rejected then raise exception 'Post exceeded 250 words'; end if;
  rejected := false;
  begin
    insert into public.bbb_customer_posts (customer_id, body) values (v_customer_id, E' \n\t');
  exception when check_violation then rejected := true;
  end;
  if not rejected then raise exception 'Blank post accepted'; end if;
  rejected := false;
  begin
    update public.bbb_customers set status = 'other' where id = v_customer_id;
  exception when check_violation then rejected := true;
  end;
  if not rejected then raise exception 'Invalid status accepted'; end if;
  rejected := false;
  begin
    insert into public.bbb_customer_posts (customer_id, body, created_at) values (v_customer_id, 'Sample', now());
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Owner could supply a post timestamp'; end if;
  rejected := false;
  begin
    update public.bbb_customers set source_message_id = gen_random_uuid() where id = v_customer_id;
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Owner could change message attribution'; end if;

  execute 'reset role';
  perform set_config('request.jwt.claim.sub', other_id::text, true);
  execute 'set local role authenticated';
  if exists (select 1 from public.bbb_customers) or exists (select 1 from public.bbb_customer_posts) then
    raise exception 'Non-owner can read owner data';
  end if;
  update public.bbb_customers set status = 'prospect' where id = v_customer_id;
  get diagnostics affected = row_count;
  if affected <> 0 then raise exception 'Non-owner can update customers'; end if;
  rejected := false;
  begin
    insert into public.bbb_customers (company_name, name, phone, email, status)
      values ('Other', '', '', '', 'customer');
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Non-owner can create customers'; end if;
  rejected := false;
  begin
    insert into public.bbb_customer_posts (customer_id, body) values (v_customer_id, 'Other');
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Non-owner can post'; end if;
  execute 'reset role';
  execute 'set local role anon';
  rejected := false;
  begin
    perform count(*) from public.bbb_customer_posts;
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Anonymous post read allowed'; end if;
  rejected := false;
  begin
    insert into public.bbb_customers (company_name, name, phone, email, status)
      values ('Anonymous', '', '', '', 'customer');
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Anonymous customer creation allowed'; end if;
  rejected := false;
  begin
    insert into public.bbb_customer_posts (customer_id, body) values (v_customer_id, 'Anonymous');
  exception when insufficient_privilege then rejected := true;
  end;
  if not rejected then raise exception 'Anonymous posting allowed'; end if;
  execute 'reset role';
end;
$$;
rollback;
