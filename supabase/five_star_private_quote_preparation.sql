-- REVIEW ONLY. Additive draft: does not migrate legacy photos or disable direct inserts.
begin;

create table public.five_star_contact_attempt_budget (
  singleton boolean primary key default true check (singleton),
  window_started_at timestamptz not null default clock_timestamp(),
  attempts integer not null check (attempts between 1 and 120)
);
alter table public.five_star_contact_attempt_budget enable row level security;
revoke all on public.five_star_contact_attempt_budget from public, anon, authenticated;

create function public.five_star_contact_reserve_attempt()
returns boolean language plpgsql security definer set search_path = ''
as $$
declare reserved boolean; attempt_time timestamptz := clock_timestamp();
begin
  insert into public.five_star_contact_attempt_budget as budget (singleton, window_started_at, attempts)
  values (true, attempt_time, 1)
  on conflict (singleton) do update
  set window_started_at = case
        when budget.window_started_at <= attempt_time - interval '10 minutes' then attempt_time
        else budget.window_started_at end,
      attempts = case
        when budget.window_started_at <= attempt_time - interval '10 minutes' then 1
        else budget.attempts + 1 end
  where budget.window_started_at <= attempt_time - interval '10 minutes' or budget.attempts < 120
  returning true into reserved;
  return coalesce(reserved, false);
end;
$$;
revoke all on function public.five_star_contact_reserve_attempt() from public, anon, authenticated;
grant execute on function public.five_star_contact_reserve_attempt() to service_role;

create table public.five_star_quote_photo_attempts (
  id uuid primary key,
  request_id uuid not null,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  photo_count smallint not null check (photo_count between 0 and 3),
  state text not null default 'pending' check (state in ('pending', 'committed', 'cleanup')),
  created_at timestamptz not null default now(),
  last_cleanup_at timestamptz
);
create table public.five_star_quote_photo_commits (
  request_id uuid primary key references public.five_star_customer_requests(id),
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$')
);
create table public.five_star_quote_photo_objects (
  request_id uuid not null references public.five_star_customer_requests(id),
  position smallint not null check (position between 0 and 2),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  object_key text not null unique,
  primary key (request_id, position)
);
alter table public.five_star_quote_photo_attempts enable row level security;
alter table public.five_star_quote_photo_commits enable row level security;
alter table public.five_star_quote_photo_objects enable row level security;
revoke all on public.five_star_quote_photo_attempts, public.five_star_quote_photo_commits,
  public.five_star_quote_photo_objects from public, anon, authenticated;
grant select on public.five_star_quote_photo_objects to authenticated;
create policy five_star_quote_photo_admin_read on public.five_star_quote_photo_objects
  for select to authenticated using (
    exists (select 1 from public.five_star_admins where user_id = (select auth.uid()))
  );

create function public.five_star_quote_begin_attempt(
  p_attempt uuid, p_request uuid, p_fingerprint text, p_count smallint
) returns void language sql security definer set search_path = ''
as $$
  insert into public.five_star_quote_photo_attempts (id, request_id, fingerprint, photo_count)
  values (p_attempt, p_request, p_fingerprint, p_count);
$$;
revoke all on function public.five_star_quote_begin_attempt(uuid, uuid, text, smallint) from public, anon, authenticated;
grant execute on function public.five_star_quote_begin_attempt(uuid, uuid, text, smallint) to service_role;

create function public.five_star_quote_finalize(
  p_attempt uuid, p_id uuid, p_fingerprint text, p_text jsonb, p_photos jsonb
) returns text language plpgsql security definer set search_path = ''
as $$
declare
  existing_fingerprint text;
  attempt public.five_star_quote_photo_attempts%rowtype;
  photo jsonb;
  ordinal bigint;
begin
  select * into attempt from public.five_star_quote_photo_attempts where id = p_attempt for update;
  if p_id is null or p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(p_text) is distinct from 'object'
    or jsonb_typeof(p_photos) is distinct from 'array'
    or jsonb_array_length(p_photos) > 3
    or (p_text->>'kind' is distinct from 'quote' and jsonb_array_length(p_photos) <> 0)
    or attempt.id is null or attempt.state <> 'pending'
    or attempt.request_id <> p_id or attempt.fingerprint <> p_fingerprint
    or attempt.photo_count <> jsonb_array_length(p_photos) then
    raise exception 'Invalid request' using errcode = '22023';
  end if;
  insert into public.five_star_customer_requests (id, kind, name, phone, email, address, body)
  values (p_id, p_text->>'kind', p_text->>'name', p_text->>'phone', p_text->>'email',
    coalesce(p_text->>'address', ''), p_text->>'body')
  on conflict (id) do nothing;
  if not found then
    select fingerprint into existing_fingerprint from public.five_star_quote_photo_commits where request_id = p_id;
    update public.five_star_quote_photo_attempts set state = 'cleanup' where id = p_attempt;
    return case when existing_fingerprint = p_fingerprint then 'duplicate' else 'conflict' end;
  end if;
  insert into public.five_star_quote_photo_commits (request_id, fingerprint) values (p_id, p_fingerprint);
  for photo, ordinal in select value, ordinality from jsonb_array_elements(p_photos) with ordinality loop
    if jsonb_typeof(photo) is distinct from 'object'
      or jsonb_typeof(photo->'type') is distinct from 'string'
      or jsonb_typeof(photo->'key') is distinct from 'string'
      or photo->>'key' <> 'five-star/' || p_attempt::text || '/' || (ordinal - 1)::text then
      raise exception 'Invalid photo' using errcode = '22023';
    end if;
    insert into public.five_star_quote_photo_objects (request_id, position, mime_type, object_key)
    values (p_id, ordinal - 1, photo->>'type', photo->>'key');
  end loop;
  update public.five_star_quote_photo_attempts set state = 'committed' where id = p_attempt;
  return 'created';
end;
$$;
revoke all on function public.five_star_quote_finalize(uuid, uuid, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.five_star_quote_finalize(uuid, uuid, text, jsonb, jsonb) to service_role;

create function public.five_star_quote_abandon_attempt(p_attempt uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update public.five_star_quote_photo_attempts set state = 'cleanup'
    where id = p_attempt and state = 'pending';
  return found;
end;
$$;
revoke all on function public.five_star_quote_abandon_attempt(uuid) from public, anon, authenticated;
grant execute on function public.five_star_quote_abandon_attempt(uuid) to service_role;

create function public.five_star_quote_cleanup_candidates(p_before timestamptz)
returns table (id uuid, photo_count smallint, state text)
language sql security definer set search_path = ''
as $$
  select a.id, a.photo_count, a.state from public.five_star_quote_photo_attempts a
  where a.state = 'cleanup' or (a.state = 'pending' and a.created_at < p_before)
  order by a.last_cleanup_at asc nulls first, a.created_at asc limit 100;
$$;
create function public.five_star_quote_cleanup_completed(p_attempt uuid)
returns void language sql security definer set search_path = ''
as $$
  update public.five_star_quote_photo_attempts set last_cleanup_at = now()
  where id = p_attempt and state = 'cleanup';
$$;
revoke all on function public.five_star_quote_cleanup_candidates(timestamptz) from public, anon, authenticated;
revoke all on function public.five_star_quote_cleanup_completed(uuid) from public, anon, authenticated;
grant execute on function public.five_star_quote_cleanup_candidates(timestamptz) to service_role;

commit;
