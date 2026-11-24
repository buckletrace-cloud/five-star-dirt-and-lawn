-- Run only when you are ready to set up Five Star in this Supabase project.
create table if not exists public.five_star_admins (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references auth.users(id) on delete cascade
);

alter table public.five_star_admins enable row level security;

revoke all on public.five_star_admins from public, anon, authenticated;
grant select on public.five_star_admins to authenticated;

drop policy if exists five_star_admin_read_own on public.five_star_admins;
create policy five_star_admin_read_own on public.five_star_admins
  for select to authenticated
  using (user_id = (select auth.uid()));
