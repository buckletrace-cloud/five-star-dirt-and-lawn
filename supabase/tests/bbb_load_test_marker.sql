-- Isolated test project only. Never run this in the Five Star project.
begin;

do $$
declare
  test_owner uuid;
begin
  if (select count(*) from auth.users) <> 1
    or exists (select 1 from storage.objects)
    or (select count(*) from public.bbb_owners) <> 1
    or (select count(*) from public.bbb_load_archive_owner) <> 1
    or exists (select 1 from public.bbb_load_companies)
    or exists (select 1 from public.bbb_load_crew)
    or exists (select 1 from public.bbb_load_members)
    or exists (select 1 from public.bbb_load_records)
    or exists (select 1 from public.bbb_load_day_counters)
    or exists (select 1 from public.bbb_load_history_archive_events)
    or exists (select 1 from public.bbb_load_item_archive_events)
    or pg_catalog.to_regprocedure('public.bbb_load_test_marker()') is not null then
    raise exception 'Unexpected test project state; stop and inspect before proceeding';
  end if;

  select id into test_owner from auth.users
  where email = 'load-log-test-owner@example.com' and email_confirmed_at is not null;
  if test_owner is null
    or not exists (select 1 from public.bbb_owners where user_id = test_owner)
    or not exists (select 1 from public.bbb_load_archive_owner where user_id = test_owner) then
    raise exception 'The fictional test owner is not configured';
  end if;
end;
$$;

create function public.bbb_load_test_marker()
returns text language sql immutable set search_path = '' as $$
  select 'bbb-load-disposable-v1'::text;
$$;
revoke all on function public.bbb_load_test_marker() from public, anon, authenticated;
grant execute on function public.bbb_load_test_marker() to anon, authenticated;

commit;
