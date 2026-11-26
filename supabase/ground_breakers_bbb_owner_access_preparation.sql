-- REVIEW ONLY: unapplied. Requires the Ground Breakers staff/materials draft and a verified BBB-owner bridge.
begin;

create table public.ground_breakers_bbb_owner_accounts (
  owner_user_id uuid primary key,
  user_id uuid not null unique references public.ground_breakers_staff_access(user_id),
  created_at timestamptz not null default now()
);
alter table public.ground_breakers_bbb_owner_accounts enable row level security;
revoke all on public.ground_breakers_bbb_owner_accounts from public, anon, authenticated;

create table public.ground_breakers_bbb_owner_access_log (
  id bigint generated always as identity primary key,
  owner_user_id uuid not null,
  user_id uuid not null references public.ground_breakers_staff_access(user_id),
  created_at timestamptz not null default now()
);
alter table public.ground_breakers_bbb_owner_access_log enable row level security;
revoke all on public.ground_breakers_bbb_owner_access_log from public, anon, authenticated;

commit;
