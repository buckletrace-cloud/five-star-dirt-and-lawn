-- REVIEW ONLY: not applied or deployed. Requires a dedicated, verified Ground Breakers identity model.
begin;

create table public.ground_breakers_inbox_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'foreman'))
);
alter table public.ground_breakers_inbox_members enable row level security;
revoke all on public.ground_breakers_inbox_members from public, anon, authenticated;

create function public.ground_breakers_can_read_inbox()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.ground_breakers_inbox_members
    where user_id = (select auth.uid()) and role in ('owner', 'foreman')
  );
$$;
revoke all on function public.ground_breakers_can_read_inbox() from public, anon;
grant execute on function public.ground_breakers_can_read_inbox() to authenticated;

create function public.ground_breakers_inbox_identity()
returns table (user_id uuid, role text) language sql stable security definer set search_path = ''
as $$
  select m.user_id, m.role from public.ground_breakers_inbox_members m
  where m.user_id = (select auth.uid()) and m.role in ('owner', 'foreman');
$$;
revoke all on function public.ground_breakers_inbox_identity() from public, anon;
grant execute on function public.ground_breakers_inbox_identity() to authenticated;

create table public.ground_breakers_requests (
  id uuid primary key,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  kind text not null check (kind in ('message', 'quote')),
  name text not null check (length(name) between 1 and 200 and length(btrim(name)) > 0),
  phone text not null check (length(phone) between 1 and 100 and length(btrim(phone)) > 0),
  email text not null check (length(email) between 1 and 254 and length(btrim(email)) > 0),
  address text not null default '' check (length(address) <= 500 and (kind <> 'quote' or length(btrim(address)) > 0)),
  body text not null check (
    length(body) between 1 and 10000 and length(btrim(body)) > 0
    and cardinality(regexp_split_to_array(btrim(body), '[[:space:]]+')) <= 250
  ),
  created_at timestamptz not null default now(),
  is_read boolean not null default false
);
create table public.ground_breakers_request_photos (
  request_id uuid not null references public.ground_breakers_requests(id) on delete cascade,
  position smallint not null check (position between 0 and 4),
  mime_type text not null check (mime_type in ('image/jpeg', 'image/png', 'image/webp')),
  object_key text not null unique,
  primary key (request_id, position)
);
create table public.ground_breakers_photo_attempts (
  id uuid primary key,
  request_id uuid not null,
  fingerprint text not null check (fingerprint ~ '^[0-9a-f]{64}$'),
  photo_count smallint not null check (photo_count between 0 and 5),
  state text not null default 'pending' check (state in ('pending', 'committed', 'cleanup')),
  created_at timestamptz not null default now(),
  last_cleanup_at timestamptz
);
alter table public.ground_breakers_requests enable row level security;
alter table public.ground_breakers_request_photos enable row level security;
alter table public.ground_breakers_photo_attempts enable row level security;
revoke all on public.ground_breakers_requests, public.ground_breakers_request_photos, public.ground_breakers_photo_attempts
  from public, anon, authenticated;
grant select on public.ground_breakers_requests, public.ground_breakers_request_photos to authenticated;
grant update (is_read) on public.ground_breakers_requests to authenticated;
create policy ground_breakers_inbox_read on public.ground_breakers_requests for select to authenticated
  using ((select public.ground_breakers_can_read_inbox()));
create policy ground_breakers_inbox_mark_read on public.ground_breakers_requests for update to authenticated
  using ((select public.ground_breakers_can_read_inbox()))
  with check ((select public.ground_breakers_can_read_inbox()));
create policy ground_breakers_inbox_photo_read on public.ground_breakers_request_photos for select to authenticated
  using ((select public.ground_breakers_can_read_inbox()));

-- Persist each unique attempt before any private objects are uploaded.
create function public.ground_breakers_begin_attempt(
  p_attempt uuid, p_request uuid, p_fingerprint text, p_count smallint
) returns void language sql security definer set search_path = ''
as $$
  insert into public.ground_breakers_photo_attempts (id, request_id, fingerprint, photo_count)
  values (p_attempt, p_request, p_fingerprint, p_count);
$$;
revoke all on function public.ground_breakers_begin_attempt(uuid, uuid, text, smallint) from public, anon, authenticated;
grant execute on function public.ground_breakers_begin_attempt(uuid, uuid, text, smallint) to service_role;

-- Only a trusted service adapter may call this after image decoding, private uploads and abuse verification.
create function public.ground_breakers_insert_request(
  p_attempt uuid, p_id uuid, p_fingerprint text, p_text jsonb, p_photos jsonb
) returns text language plpgsql security definer set search_path = ''
as $$
declare
  existing_fingerprint text;
  attempt public.ground_breakers_photo_attempts%rowtype;
  photo jsonb;
  ordinal bigint;
begin
  select * into attempt from public.ground_breakers_photo_attempts where id = p_attempt for update;
  if p_id is null or p_fingerprint is null or p_fingerprint !~ '^[0-9a-f]{64}$'
    or jsonb_typeof(p_text) is distinct from 'object'
    or jsonb_typeof(p_photos) is distinct from 'array'
    or jsonb_array_length(p_photos) > 5
    or (p_text->>'kind' is distinct from 'quote' and jsonb_array_length(p_photos) <> 0)
    or attempt.id is null or attempt.state <> 'pending'
    or attempt.request_id <> p_id or attempt.fingerprint <> p_fingerprint
    or attempt.photo_count <> jsonb_array_length(p_photos) then
    raise exception 'Invalid request' using errcode = '22023';
  end if;
  insert into public.ground_breakers_requests (id, fingerprint, kind, name, phone, email, address, body)
  values (p_id, p_fingerprint, p_text->>'kind', p_text->>'name', p_text->>'phone', p_text->>'email',
    coalesce(p_text->>'address', ''), p_text->>'body')
  on conflict (id) do nothing;
  if not found then
    select fingerprint into existing_fingerprint from public.ground_breakers_requests where id = p_id;
    update public.ground_breakers_photo_attempts set state = 'cleanup' where id = p_attempt;
    return case when existing_fingerprint = p_fingerprint then 'duplicate' else 'conflict' end;
  end if;
  for photo, ordinal in select value, ordinality from jsonb_array_elements(p_photos) with ordinality loop
    if jsonb_typeof(photo) is distinct from 'object'
      or jsonb_typeof(photo->'type') is distinct from 'string'
      or jsonb_typeof(photo->'key') is distinct from 'string'
      or photo->>'key' <> 'ground-breakers/' || p_attempt::text || '/' || (ordinal - 1)::text then
      raise exception 'Invalid photo' using errcode = '22023';
    end if;
    insert into public.ground_breakers_request_photos (request_id, position, mime_type, object_key)
    values (p_id, ordinal - 1, photo->>'type', photo->>'key');
  end loop;
  update public.ground_breakers_photo_attempts set state = 'committed' where id = p_attempt;
  return 'created';
end;
$$;
revoke all on function public.ground_breakers_insert_request(uuid, uuid, text, jsonb, jsonb) from public, anon, authenticated;
grant execute on function public.ground_breakers_insert_request(uuid, uuid, text, jsonb, jsonb) to service_role;

create function public.ground_breakers_abandon_attempt(p_attempt uuid)
returns boolean language plpgsql security definer set search_path = ''
as $$
begin
  update public.ground_breakers_photo_attempts set state = 'cleanup'
    where id = p_attempt and state = 'pending';
  return found;
end;
$$;
revoke all on function public.ground_breakers_abandon_attempt(uuid) from public, anon, authenticated;
grant execute on function public.ground_breakers_abandon_attempt(uuid) to service_role;

create function public.ground_breakers_cleanup_candidates(p_before timestamptz)
returns table (id uuid, photo_count smallint, state text)
language sql security definer set search_path = ''
as $$
  select a.id, a.photo_count, a.state from public.ground_breakers_photo_attempts a
  where a.state = 'cleanup' or (a.state = 'pending' and a.created_at < p_before)
  order by a.last_cleanup_at asc nulls first, a.created_at asc limit 100;
$$;
create function public.ground_breakers_cleanup_completed(p_attempt uuid)
returns void language sql security definer set search_path = ''
as $$
  update public.ground_breakers_photo_attempts set last_cleanup_at = now()
  where id = p_attempt and state = 'cleanup';
$$;
revoke all on function public.ground_breakers_cleanup_candidates(timestamptz) from public, anon, authenticated;
revoke all on function public.ground_breakers_cleanup_completed(uuid) from public, anon, authenticated;
grant execute on function public.ground_breakers_cleanup_candidates(timestamptz) to service_role;
grant execute on function public.ground_breakers_cleanup_completed(uuid) to service_role;

commit;
