-- Run only in the Dirtworks project, after dirtworks_properties.sql.
begin;
alter table public.dirtworks_properties
  drop constraint if exists dirtworks_properties_status_check;
alter table public.dirtworks_properties
  add constraint dirtworks_properties_status_check
  check (status in ('Active', 'Unactive', 'Not set'));
commit;
