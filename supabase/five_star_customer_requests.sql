-- Apply to the Five Star project after five_star_admin.sql and five_star_crew.sql.
begin;

alter table public.five_star_crew drop constraint if exists five_star_crew_position_check;
alter table public.five_star_crew add constraint five_star_crew_position_check
  check (position in ('Owner', 'Lawn Care', 'SOD', 'Truck Driver'));

create table if not exists public.five_star_customer_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('message', 'quote')),
  name text not null check (length(btrim(name)) between 1 and 200),
  phone text not null check (length(btrim(phone)) between 1 and 100),
  email text not null check (length(btrim(email)) between 1 and 254),
  address text not null default '' check (length(address) <= 500 and (kind <> 'quote' or length(btrim(address)) > 0)),
  body text not null check (length(btrim(body)) between 1 and 10000 and cardinality(regexp_split_to_array(btrim(body), E'\\s+')) <= 250),
  created_at timestamptz not null default now()
);

create or replace function public.five_star_valid_quote_photos(value jsonb)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  photo jsonb;
  photo_text text;
begin
  if jsonb_typeof(value) is distinct from 'array' then
    return false;
  end if;
  if jsonb_array_length(value) > 3 then
    return false;
  end if;
  for photo in select * from jsonb_array_elements(value) loop
    if jsonb_typeof(photo) is distinct from 'string' then
      return false;
    end if;
    photo_text := photo #>> '{}';
    if length(photo_text) > 2796230 or photo_text !~ '^data:image/(jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$' then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

alter table public.five_star_customer_requests
  add column if not exists photos jsonb not null default '[]'::jsonb,
  add column if not exists is_read boolean not null default false;
alter table public.five_star_customer_requests drop constraint if exists five_star_request_photos_check;
alter table public.five_star_customer_requests add constraint five_star_request_photos_check
  check (public.five_star_valid_quote_photos(photos) and (kind = 'quote' or photos = '[]'::jsonb));

alter table public.five_star_customer_requests enable row level security;
revoke all on public.five_star_customer_requests from public, anon, authenticated;
grant insert (kind, name, phone, email, address, body, photos) on public.five_star_customer_requests to anon, authenticated;
grant select on public.five_star_customer_requests to authenticated;
revoke update (is_read) on public.five_star_customer_requests from public, anon, authenticated;
grant update (is_read) on public.five_star_customer_requests to authenticated;

drop policy if exists five_star_requests_submit on public.five_star_customer_requests;
create policy five_star_requests_submit on public.five_star_customer_requests
  for insert to anon, authenticated with check (true);

drop policy if exists five_star_requests_admin_read on public.five_star_customer_requests;
create policy five_star_requests_admin_read on public.five_star_customer_requests
  for select to authenticated
  using (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())));

drop policy if exists five_star_requests_admin_update on public.five_star_customer_requests;
create policy five_star_requests_admin_update on public.five_star_customer_requests
  for update to authenticated
  using (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())))
  with check (exists (select 1 from public.five_star_admins where user_id = (select auth.uid())));

commit;
