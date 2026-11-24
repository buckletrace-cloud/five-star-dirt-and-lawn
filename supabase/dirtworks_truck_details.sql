-- Run only in the Dirtworks project, after dirtworks_crew_resources.sql.
begin;

alter table public.dirtworks_trucks
  add column if not exists make text not null default '' check (length(make) <= 100 and make = btrim(make)),
  add column if not exists model text not null default '' check (length(model) <= 100 and model = btrim(model)),
  add column if not exists license_plate text not null default '' check (length(license_plate) <= 60 and license_plate = btrim(license_plate));

create table if not exists public.dirtworks_truck_comments (
  id uuid primary key default gen_random_uuid(),
  truck_id uuid not null references public.dirtworks_trucks(id) on delete cascade,
  body text not null check (length(regexp_replace(body, E'^\\s+|\\s+$', '', 'g')) > 0 and cardinality(regexp_split_to_array(regexp_replace(body, E'^\\s+|\\s+$', '', 'g'), E'\\s+')) <= 250),
  author_id uuid not null references auth.users(id),
  author_name text not null,
  created_at timestamptz not null default now()
);
alter table public.dirtworks_truck_comments enable row level security;
revoke all on public.dirtworks_truck_comments from public, anon, authenticated;
grant select on public.dirtworks_truck_comments to authenticated;
drop policy if exists dirtworks_truck_comments_read on public.dirtworks_truck_comments;
create policy dirtworks_truck_comments_read on public.dirtworks_truck_comments
  for select to authenticated
  using (exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())));

create or replace function public.dirtworks_add_truck_comment(p_truck_id uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_body text := regexp_replace(p_body, E'^\\s+|\\s+$', '', 'g');
begin
  if not exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())) then
    raise exception 'Dirtworks foreman access is required' using errcode = '42501';
  end if;
  if v_body is null or length(v_body) = 0 or cardinality(regexp_split_to_array(v_body, E'\\s+')) > 250 then
    raise exception 'Enter a comment of at most 250 words' using errcode = '22023';
  end if;
  insert into public.dirtworks_truck_comments (truck_id, body, author_id, author_name)
    values (p_truck_id, v_body, (select auth.uid()),
      coalesce(nullif((select auth.jwt()) ->> 'email', ''), (select auth.uid())::text))
    returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.dirtworks_add_truck_comment(uuid, text) from public, anon, authenticated;
grant execute on function public.dirtworks_add_truck_comment(uuid, text) to authenticated;

create or replace function public.dirtworks_save_truck(
  p_id uuid, p_truck_number text, p_make text, p_model text,
  p_dot_number text, p_license_plate text, p_comment text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())) then
    raise exception 'Dirtworks foreman access is required' using errcode = '42501';
  end if;
  if p_id is null then
    insert into public.dirtworks_trucks (truck_number, make, model, dot_number, license_plate)
      values (btrim(p_truck_number), btrim(p_make), btrim(p_model), btrim(p_dot_number), btrim(p_license_plate))
      returning id into v_id;
  else
    update public.dirtworks_trucks set truck_number = btrim(p_truck_number), make = btrim(p_make),
      model = btrim(p_model), dot_number = btrim(p_dot_number), license_plate = btrim(p_license_plate)
      where id = p_id returning id into v_id;
    if v_id is null then raise exception 'Truck not found' using errcode = 'P0002'; end if;
  end if;
  if p_comment is not null and length(regexp_replace(p_comment, E'^\\s+|\\s+$', '', 'g')) > 0 then
    perform public.dirtworks_add_truck_comment(v_id, p_comment);
  end if;
  return v_id;
end;
$$;
revoke all on function public.dirtworks_save_truck(uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.dirtworks_save_truck(uuid, text, text, text, text, text, text) to authenticated;

commit;
