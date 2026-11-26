-- Apply in the Five Star project after five_star_owner_foremen.sql.
begin;

create table if not exists public.bbb_owner_messages (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 200),
  email text not null check (
    length(btrim(email)) between 3 and 254
    and email ~* '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'
  ),
  phone text not null default '' check (length(phone) <= 100),
  body text not null check (length(btrim(body)) between 1 and 4000),
  is_read boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists bbb_owner_messages_created_idx
  on public.bbb_owner_messages (created_at desc, id desc);

alter table public.bbb_owner_messages enable row level security;
revoke all on public.bbb_owner_messages from public, anon, authenticated;
grant insert (name, email, phone, body) on public.bbb_owner_messages to anon, authenticated;
grant select on public.bbb_owner_messages to authenticated;
grant update (is_read) on public.bbb_owner_messages to authenticated;

drop policy if exists bbb_owner_messages_submit on public.bbb_owner_messages;
create policy bbb_owner_messages_submit on public.bbb_owner_messages
  for insert to anon, authenticated with check (true);

drop policy if exists bbb_owner_messages_read on public.bbb_owner_messages;
create policy bbb_owner_messages_read on public.bbb_owner_messages
  for select to authenticated
  using (exists (
    select 1 from public.bbb_owners where user_id = (select auth.uid())
  ));

drop policy if exists bbb_owner_messages_update on public.bbb_owner_messages;
create policy bbb_owner_messages_update on public.bbb_owner_messages
  for update to authenticated
  using (exists (
    select 1 from public.bbb_owners where user_id = (select auth.uid())
  ))
  with check (exists (
    select 1 from public.bbb_owners where user_id = (select auth.uid())
  ));

commit;
