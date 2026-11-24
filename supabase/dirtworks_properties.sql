-- Run only in the Dirtworks project, after dirtworks_foreman.sql.
begin;

create table if not exists public.dirtworks_property_admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);
alter table public.dirtworks_property_admins enable row level security;
revoke all on public.dirtworks_property_admins from public, anon, authenticated;
grant select on public.dirtworks_property_admins to authenticated;
drop policy if exists dirtworks_property_admins_read_own on public.dirtworks_property_admins;
create policy dirtworks_property_admins_read_own on public.dirtworks_property_admins
  for select to authenticated using (user_id = (select auth.uid()));

create table if not exists public.dirtworks_properties (
  id uuid primary key default gen_random_uuid(),
  pid text not null unique check (pid ~ '^[0-9]{6}$'),
  name text not null check (length(name) between 1 and 200 and name = btrim(name)),
  owner text not null default '' check (length(owner) <= 200 and owner = btrim(owner)),
  phone text not null default '' check (length(phone) <= 40 and phone = btrim(phone)),
  email text not null default '' check (length(email) <= 254 and email = btrim(email)),
  address text not null default '' check (length(address) <= 500 and address = btrim(address)),
  status text not null check (status in ('Active', 'Unactive'))
);
alter table public.dirtworks_properties enable row level security;
revoke all on public.dirtworks_properties from public, anon, authenticated;
grant select on public.dirtworks_properties to authenticated;
drop policy if exists dirtworks_properties_read on public.dirtworks_properties;
create policy dirtworks_properties_read on public.dirtworks_properties for select to authenticated
  using (exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())));

create table if not exists public.dirtworks_property_comments (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.dirtworks_properties(id) on delete cascade,
  body text not null check (length(regexp_replace(body, E'^\\s+|\\s+$', '', 'g')) > 0 and cardinality(regexp_split_to_array(regexp_replace(body, E'^\\s+|\\s+$', '', 'g'), E'\\s+')) <= 250),
  author_id uuid not null references auth.users(id),
  author_name text not null,
  created_at timestamptz not null default now()
);
alter table public.dirtworks_property_comments enable row level security;
revoke all on public.dirtworks_property_comments from public, anon, authenticated;
grant select on public.dirtworks_property_comments to authenticated;
drop policy if exists dirtworks_property_comments_read on public.dirtworks_property_comments;
create policy dirtworks_property_comments_read on public.dirtworks_property_comments for select to authenticated
  using (exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())));

create or replace function public.dirtworks_save_property(
  p_id uuid, p_pid text, p_name text, p_owner text, p_phone text, p_email text, p_address text, p_status text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_admin boolean; v_pid text;
begin
  if not exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())) then
    raise exception 'Dirtworks foreman access is required' using errcode = '42501';
  end if;
  v_admin := exists (select 1 from public.dirtworks_property_admins where user_id = (select auth.uid()));
  if p_id is null then
    if not v_admin then raise exception 'Property admin access is required to create a PID' using errcode = '42501'; end if;
    insert into public.dirtworks_properties (pid, name, owner, phone, email, address, status)
      values (p_pid, btrim(p_name), btrim(p_owner), btrim(p_phone), btrim(p_email), btrim(p_address), p_status)
      returning id into v_id;
  else
    select pid into v_pid from public.dirtworks_properties where id = p_id for update;
    if not found then raise exception 'Property not found' using errcode = 'P0002'; end if;
    if p_pid is distinct from v_pid and not v_admin then
      raise exception 'Property admin access is required to change a PID' using errcode = '42501';
    end if;
    update public.dirtworks_properties set pid = p_pid, name = btrim(p_name), owner = btrim(p_owner),
      phone = btrim(p_phone), email = btrim(p_email), address = btrim(p_address), status = p_status
      where id = p_id returning id into v_id;
  end if;
  return v_id;
end;
$$;
revoke all on function public.dirtworks_save_property(uuid, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.dirtworks_save_property(uuid, text, text, text, text, text, text, text) to authenticated;

create or replace function public.dirtworks_add_property_comment(p_property_id uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_body text := regexp_replace(p_body, E'^\\s+|\\s+$', '', 'g');
begin
  if not exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())) then
    raise exception 'Dirtworks foreman access is required' using errcode = '42501';
  end if;
  if v_body is null or length(v_body) = 0 or cardinality(regexp_split_to_array(v_body, E'\\s+')) > 250 then
    raise exception 'Enter a comment of at most 250 words' using errcode = '22023';
  end if;
  insert into public.dirtworks_property_comments (property_id, body, author_id, author_name)
    values (p_property_id, v_body, (select auth.uid()),
      coalesce(nullif((select auth.jwt()) ->> 'email', ''), (select auth.uid())::text))
    returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.dirtworks_add_property_comment(uuid, text) from public, anon, authenticated;
grant execute on function public.dirtworks_add_property_comment(uuid, text) to authenticated;

commit;
