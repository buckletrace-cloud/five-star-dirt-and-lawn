-- REVIEW ONLY. Do not apply or enable without the security and deployment review in SUPABASE_SETUP.md.
-- Requires five_star_history_archive_owner_preparation.sql, customer requests and private-quote photo tables.
begin;

alter table public.five_star_customer_requests
  add column archived_at timestamptz,
  add column archived_by uuid,
  add constraint five_star_request_archive_pair
    check ((archived_at is null) = (archived_by is null));

create table public.five_star_request_archive_events (
  id bigint generated always as identity primary key,
  request_id uuid not null references public.five_star_customer_requests(id),
  actor_id uuid not null,
  archived boolean not null,
  created_at timestamptz not null default now()
);
alter table public.five_star_request_archive_events enable row level security;
revoke all on public.five_star_request_archive_events from public, anon, authenticated, service_role;

revoke update, delete on public.five_star_customer_requests from public, anon, authenticated;
grant update (is_read) on public.five_star_customer_requests to authenticated;

create policy five_star_request_active_read on public.five_star_customer_requests
  as restrictive for select to authenticated using (archived_at is null);
create policy five_star_request_active_update on public.five_star_customer_requests
  as restrictive for update to authenticated
  using (archived_at is null) with check (archived_at is null and archived_by is null);
create policy five_star_request_active_insert on public.five_star_customer_requests
  as restrictive for insert to anon, authenticated
  with check (archived_at is null and archived_by is null);

create function public.five_star_request_protect_archive()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' then
    raise exception 'Requests must be archived, not deleted' using errcode = '42501';
  end if;
  if current_user in ('anon', 'authenticated') and
    (new.archived_at is distinct from old.archived_at or new.archived_by is distinct from old.archived_by) then
    raise exception 'Use the request archive function' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.five_star_request_protect_archive() from public, anon, authenticated;
create trigger five_star_request_protect_archive
  before update or delete on public.five_star_customer_requests
  for each row execute function public.five_star_request_protect_archive();

create function public.five_star_request_photo_visible(p_request_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.five_star_admins where user_id = (select auth.uid())) and exists (
    select 1 from public.five_star_customer_requests r
    where r.id = p_request_id
      and (r.archived_at is null or public.five_star_history_archive_owner())
  );
$$;
revoke all on function public.five_star_request_photo_visible(uuid) from public, anon, authenticated;
grant execute on function public.five_star_request_photo_visible(uuid) to authenticated;
create policy five_star_quote_photo_active_read on public.five_star_quote_photo_objects
  as restrictive for select to authenticated
  using (public.five_star_request_photo_visible(request_id));

create function public.five_star_archived_requests(p_kind text)
returns setof public.five_star_customer_requests
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.five_star_history_archive_owner() then
    raise exception 'Designated Five Star archive owner access is required' using errcode = '42501';
  end if;
  if p_kind is null or p_kind not in ('message', 'quote') then
    raise exception 'A valid request type is required' using errcode = '22023';
  end if;
  return query select r.* from public.five_star_customer_requests r
    where r.archived_at is not null and r.kind = p_kind order by r.created_at desc, r.id;
end;
$$;
revoke all on function public.five_star_archived_requests(text) from public, anon, authenticated;
grant execute on function public.five_star_archived_requests(text) to authenticated;

create function public.five_star_set_request_archived(p_id uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  perform public.five_star_lock_history_archive_owner();
  if p_id is null or p_archived is null then
    raise exception 'A request and archive action are required' using errcode = '22023';
  end if;
  update public.five_star_customer_requests
    set archived_at = case when p_archived then now() else null end,
        archived_by = case when p_archived then (select auth.uid()) else null end
    where id = p_id and (archived_at is not null) is distinct from p_archived;
  if not found then
    raise exception 'Request not found or archive status changed' using errcode = 'P0002';
  end if;
  insert into public.five_star_request_archive_events (request_id, actor_id, archived)
    values (p_id, (select auth.uid()), p_archived);
end;
$$;
revoke all on function public.five_star_set_request_archived(uuid, boolean) from public, anon, authenticated;
grant execute on function public.five_star_set_request_archived(uuid, boolean) to authenticated;

commit;
