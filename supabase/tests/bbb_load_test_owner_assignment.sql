-- Isolated test project only. Never run this in the Five Star project.
begin;

do $$
declare
  test_owner uuid;
begin
  if (select count(*) from auth.users) <> 1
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
    raise exception 'Unexpected test project state; stop and inspect before proceeding';
  end if;

  select id into test_owner from auth.users
  where email = 'load-log-test-owner@example.com' and email_confirmed_at is not null;
  if test_owner is null then
    raise exception 'The confirmed fictional test owner was not found';
  end if;

  insert into public.bbb_owners (user_id) values (test_owner);
  insert into public.bbb_load_archive_owner (user_id) values (test_owner);
end;
$$;

commit;
