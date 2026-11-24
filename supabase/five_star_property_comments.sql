-- Apply in the Five Star project after five_star_crew_auth.sql and five_star_property_categories.sql.
begin;

create table if not exists public.five_star_property_comments (
  id uuid primary key default gen_random_uuid(),
  property_id uuid not null references public.five_star_lawn_properties(id),
  body text not null check (
    length(btrim(body)) between 1 and 10000
    and cardinality(regexp_split_to_array(btrim(body), '[[:space:]]+')) <= 250
  ),
  author_id uuid not null references auth.users(id),
  author_name text not null,
  request_id text not null check (length(request_id) between 1 and 100),
  created_at timestamptz not null default now(),
  unique (author_id, request_id)
);

create index if not exists five_star_property_comments_property_idx
  on public.five_star_property_comments (property_id, created_at, id);

alter table public.five_star_property_comments enable row level security;
revoke all on public.five_star_property_comments from public, anon, authenticated;
grant select on public.five_star_property_comments to authenticated;

drop policy if exists five_star_property_comments_read on public.five_star_property_comments;
create policy five_star_property_comments_read on public.five_star_property_comments
  for select to authenticated using (
    exists (select 1 from public.five_star_admins where user_id = (select auth.uid()))
    or (
      'Lawn-Care' = any(public.five_star_my_sections())
      and exists (select 1 from public.five_star_lawn_properties p
        where p.id = property_id and p.property_type = 'Lawn Care')
    )
  );

create or replace function public.five_star_add_property_comment(
  p_property_id uuid, p_body text, p_request_id text
) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  actor_id uuid := (select auth.uid());
  actor_name text;
  saved public.five_star_property_comments%rowtype;
begin
  if actor_id is null or not (
    exists (select 1 from public.five_star_admins where user_id = actor_id)
    or (
      'Lawn-Care' = any(public.five_star_my_sections())
      and exists (select 1 from public.five_star_lawn_properties p
        where p.id = p_property_id and p.property_type = 'Lawn Care')
    )
  ) then
    raise exception 'Lawn-Care access required' using errcode = '42501';
  end if;
  if exists (select 1 from public.five_star_admins where user_id = actor_id) then
    actor_name := 'Admin';
  else
    select c.first_name || ' ' || c.last_name into actor_name
    from public.five_star_crew c
    join public.five_star_crew_accounts a on a.profile_id = c.id
    where a.user_id = actor_id;
  end if;
  if actor_name is null then raise exception 'Could not identify the comment author'; end if;

  insert into public.five_star_property_comments (property_id, body, author_id, author_name, request_id)
    values (p_property_id, btrim(p_body), actor_id, actor_name, p_request_id)
    on conflict (author_id, request_id) do nothing;
  select * into saved from public.five_star_property_comments
    where author_id = actor_id and request_id = p_request_id;
  if saved.id is null or saved.property_id is distinct from p_property_id
     or saved.body is distinct from btrim(p_body) then
    raise exception 'Comment request does not match the saved comment';
  end if;
  return saved.id;
end;
$$;
revoke all on function public.five_star_add_property_comment(uuid, text, text) from public, anon, authenticated;
grant execute on function public.five_star_add_property_comment(uuid, text, text) to authenticated;

commit;
