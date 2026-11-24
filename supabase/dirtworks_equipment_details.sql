-- Run only in the Dirtworks project, after dirtworks_equipment.sql.
begin;

alter table public.dirtworks_equipment_items
  add column if not exists brand text not null default '' check (length(brand) <= 100 and brand = btrim(brand)),
  add column if not exists model text not null default '' check (length(model) <= 100 and model = btrim(model)),
  add column if not exists serial_number text not null default '' check (length(serial_number) <= 100 and serial_number = btrim(serial_number));

create table if not exists public.dirtworks_equipment_comments (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.dirtworks_equipment_items(id) on delete cascade,
  body text not null check (length(regexp_replace(body, E'^\\s+|\\s+$', '', 'g')) > 0 and cardinality(regexp_split_to_array(regexp_replace(body, E'^\\s+|\\s+$', '', 'g'), E'\\s+')) <= 250),
  author_id uuid not null references auth.users(id),
  author_name text not null,
  created_at timestamptz not null default now()
);
alter table public.dirtworks_equipment_comments enable row level security;
revoke all on public.dirtworks_equipment_comments from public, anon, authenticated;
grant select on public.dirtworks_equipment_comments to authenticated;
drop policy if exists dirtworks_equipment_comments_read on public.dirtworks_equipment_comments;
create policy dirtworks_equipment_comments_read on public.dirtworks_equipment_comments
  for select to authenticated
  using (exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())));

create or replace function public.dirtworks_add_equipment_comment(p_item_id uuid, p_body text)
returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_body text := regexp_replace(p_body, E'^\\s+|\\s+$', '', 'g');
begin
  if not exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())) then
    raise exception 'Dirtworks foreman access is required' using errcode = '42501';
  end if;
  if v_body is null or length(v_body) = 0 or cardinality(regexp_split_to_array(v_body, E'\\s+')) > 250 then
    raise exception 'Enter a comment of at most 250 words' using errcode = '22023';
  end if;
  insert into public.dirtworks_equipment_comments (item_id, body, author_id, author_name)
    values (p_item_id, v_body, (select auth.uid()),
      coalesce(nullif((select auth.jwt()) ->> 'email', ''), (select auth.uid())::text))
    returning id into v_id;
  return v_id;
end;
$$;
revoke all on function public.dirtworks_add_equipment_comment(uuid, text) from public, anon, authenticated;
grant execute on function public.dirtworks_add_equipment_comment(uuid, text) to authenticated;

create or replace function public.dirtworks_save_equipment_item(
  p_id uuid, p_category text, p_name text, p_brand text, p_model text,
  p_serial_number text, p_comment text
) returns uuid language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  if not exists (select 1 from public.dirtworks_foremen where user_id = (select auth.uid())) then
    raise exception 'Dirtworks foreman access is required' using errcode = '42501';
  end if;
  if p_id is null then
    insert into public.dirtworks_equipment_items (category, name, brand, model, serial_number)
      values (p_category, btrim(p_name), btrim(p_brand), btrim(p_model), btrim(p_serial_number))
      returning id into v_id;
  else
    update public.dirtworks_equipment_items set name = btrim(p_name), brand = btrim(p_brand),
      model = btrim(p_model), serial_number = btrim(p_serial_number)
      where id = p_id and category = p_category returning id into v_id;
    if v_id is null then raise exception 'Equipment item not found' using errcode = 'P0002'; end if;
  end if;
  if p_comment is not null and length(regexp_replace(p_comment, E'^\\s+|\\s+$', '', 'g')) > 0 then
    perform public.dirtworks_add_equipment_comment(v_id, p_comment);
  end if;
  return v_id;
end;
$$;
revoke all on function public.dirtworks_save_equipment_item(uuid, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.dirtworks_save_equipment_item(uuid, text, text, text, text, text, text) to authenticated;

commit;
