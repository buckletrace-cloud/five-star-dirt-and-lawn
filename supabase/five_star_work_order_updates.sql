-- Apply in the Five Star project after five_star_crew_auth.sql.
-- Existing orders remain unassigned until edited; earlier comments are preserved.
begin;

alter table public.five_star_lawn_work
  add column if not exists assigned_crew_ids uuid[] not null default array[]::uuid[];

create table if not exists public.five_star_lawn_work_comments (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null references public.five_star_lawn_work(id) on delete cascade deferrable initially deferred,
  body text not null check (length(btrim(body)) > 0),
  author_id uuid,
  author_name text not null,
  created_at timestamptz default now()
);
alter table public.five_star_lawn_work_comments enable row level security;
revoke all on public.five_star_lawn_work_comments from public, anon, authenticated;
grant select on public.five_star_lawn_work_comments to authenticated;
drop policy if exists five_star_lawn_comments_read on public.five_star_lawn_work_comments;
create policy five_star_lawn_comments_read on public.five_star_lawn_work_comments
  for select to authenticated using (
    exists (select 1 from public.five_star_admins where user_id = (select auth.uid()))
    or 'Lawn-Care' = any(public.five_star_my_sections())
  );

drop trigger if exists five_star_lawn_work_audit on public.five_star_lawn_work;
insert into public.five_star_lawn_work_comments (work_id, body, author_name, created_at)
  select id, comment, 'Unknown (earlier comment)', null
  from public.five_star_lawn_work where btrim(comment) <> '';
update public.five_star_lawn_work set comment = '' where btrim(comment) <> '';

create or replace function public.five_star_lawn_crew_choices()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if not (exists (select 1 from public.five_star_admins where user_id = (select auth.uid()))
          or 'Lawn-Care' = any(public.five_star_my_sections())) then
    raise exception 'Lawn-Care access required';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', id, 'first_name', first_name, 'last_name', last_name)
      order by last_name, first_name, id)
    from public.five_star_crew
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.five_star_lawn_crew_choices() from public, anon, authenticated;
grant execute on function public.five_star_lawn_crew_choices() to authenticated;

create or replace function public.five_star_my_todos(p_date date)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare profile uuid;
begin
  select profile_id into profile from public.five_star_crew_accounts
    where user_id = (select auth.uid());
  if profile is null then raise exception 'Crew sign-in required'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', w.id, 'description', w.description, 'owner_name', p.owner_name,
      'address', p.address, 'scheduled_date', w.scheduled_date
    ) order by p.owner_name, w.id)
    from public.five_star_lawn_work w
    join public.five_star_lawn_properties p on p.id = w.property_id
    where profile = any(w.assigned_crew_ids) and w.scheduled_date = p_date and w.finished_date is null
  ), '[]'::jsonb);
end;
$$;
revoke all on function public.five_star_my_todos(date) from public, anon, authenticated;
grant execute on function public.five_star_my_todos(date) to authenticated;

create or replace function public.five_star_audit_lawn_work()
returns trigger language plpgsql security definer set search_path = '' as $$
declare
  actor_name text;
  valid_count integer;
begin
  if cardinality(new.assigned_crew_ids) not between 1 and 3
     or array_position(new.assigned_crew_ids, null) is not null then
    raise exception 'Assign one to three crew members';
  end if;
  select count(distinct c.id) into valid_count
    from public.five_star_crew c where c.id = any(new.assigned_crew_ids);
  if valid_count <> cardinality(new.assigned_crew_ids) then
    raise exception 'Assigned crew members must be different and exist';
  end if;
  if length(btrim(coalesce(new.comment, ''))) > 0 then
    if exists (select 1 from public.five_star_admins where user_id = (select auth.uid())) then
      actor_name := 'Admin';
    else
      select c.first_name || ' ' || c.last_name into actor_name
      from public.five_star_crew c join public.five_star_crew_accounts a on a.profile_id = c.id
      where a.user_id = (select auth.uid());
    end if;
    if actor_name is null then raise exception 'Could not identify the comment author'; end if;
    insert into public.five_star_lawn_work_comments (work_id, body, author_id, author_name)
      values (new.id, btrim(new.comment), (select auth.uid()), actor_name);
  end if;
  new.comment := '';
  return new;
end;
$$;
revoke all on function public.five_star_audit_lawn_work() from public, anon, authenticated;
create trigger five_star_lawn_work_audit before insert or update on public.five_star_lawn_work
  for each row execute function public.five_star_audit_lawn_work();

commit;
