-- Run only in the separate Dirtworks Supabase project.
begin;

create table if not exists public.dirtworks_foremen (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.dirtworks_foremen enable row level security;
revoke all on public.dirtworks_foremen from public, anon, authenticated;
grant select on public.dirtworks_foremen to authenticated;

drop policy if exists dirtworks_foremen_read_own on public.dirtworks_foremen;
create policy dirtworks_foremen_read_own on public.dirtworks_foremen
  for select to authenticated using (user_id = (select auth.uid()));

commit;
