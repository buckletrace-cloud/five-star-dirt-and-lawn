-- Isolated test project only. Never run this in the Five Star project.
-- Generated from the five Load Log migration scripts; keep them in sync.
begin;

do $$
begin
  if exists (select 1 from auth.users)
    or exists (select 1 from storage.objects)
    or pg_catalog.to_regclass('public.bbb_owners') is null
    or exists (
      select 1 from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid = c.relnamespace
      where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
        and c.relname <> 'bbb_owners'
    )
    or exists (
      select 1 from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
      where n.nspname = 'public' and left(p.proname, 4) = 'bbb_'
    ) then
    raise exception 'Unexpected test project state; stop and inspect before proceeding';
  end if;
end;
$$;

-- Source: supabase/bbb_load_companies.sql
-- Apply in the Five Star project after five_star_owner_foremen.sql.

create table if not exists public.bbb_load_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 200),
  contact_person text not null default '' check (length(contact_person) <= 200),
  phone text not null default '' check (length(phone) <= 100),
  email text not null default '' check (length(email) <= 254),
  address text not null default '' check (length(address) <= 500),
  notes text not null default '' check (length(notes) <= 4000),
  created_at timestamptz not null default now()
);

create table if not exists public.bbb_load_crew (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.bbb_load_companies(id) on delete restrict,
  first_name text not null check (length(btrim(first_name)) between 1 and 100),
  last_name text not null check (length(btrim(last_name)) between 1 and 100),
  truck_number text not null default '' check (length(truck_number) <= 60),
  dot_number text not null default '' check (length(dot_number) <= 60),
  phone text not null default '' check (length(phone) <= 100),
  created_at timestamptz not null default now()
);

create index if not exists bbb_load_crew_company_idx on public.bbb_load_crew (company_id, last_name, first_name, id);

alter table public.bbb_load_companies enable row level security;
alter table public.bbb_load_crew enable row level security;
revoke all on public.bbb_load_companies, public.bbb_load_crew from public, anon, authenticated;
grant select, insert on public.bbb_load_companies, public.bbb_load_crew to authenticated;
grant update (name, contact_person, phone, email, address, notes) on public.bbb_load_companies to authenticated;

drop policy if exists bbb_load_companies_owner on public.bbb_load_companies;
create policy bbb_load_companies_owner on public.bbb_load_companies
  for all to authenticated
  using (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())))
  with check (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())));

drop policy if exists bbb_load_crew_owner on public.bbb_load_crew;
create policy bbb_load_crew_owner on public.bbb_load_crew
  for all to authenticated
  using (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())))
  with check (exists (select 1 from public.bbb_owners where user_id = (select auth.uid())));


-- Source: supabase/bbb_load_workflow.sql
-- Apply in the Five Star project after bbb_load_companies.sql.

do $$ begin
  if pg_catalog.to_regclass('public.bbb_load_item_archive_events') is not null then
    raise exception 'Do not reapply bbb_load_workflow.sql after the item archive migration';
  end if;
end $$;

do $$ begin
  if not exists (select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.bbb_load_crew'::regclass and conname = 'bbb_load_crew_id_company_unique') then
    alter table public.bbb_load_crew add constraint bbb_load_crew_id_company_unique unique (id, company_id);
  end if;
end $$;

create table if not exists public.bbb_load_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  company_id uuid not null references public.bbb_load_companies(id),
  role text not null check (role in ('admin', 'driver')),
  crew_id uuid unique,
  foreign key (crew_id, company_id) references public.bbb_load_crew(id, company_id),
  check ((role = 'driver' and crew_id is not null) or (role = 'admin' and crew_id is null))
);
alter table public.bbb_load_members enable row level security;
revoke all on public.bbb_load_members from public, anon, authenticated;
grant select on public.bbb_load_members to authenticated;
grant select, insert on public.bbb_load_members to service_role;
grant select on public.bbb_load_crew, public.bbb_load_companies to service_role;
drop policy if exists bbb_load_members_self on public.bbb_load_members;
create policy bbb_load_members_self on public.bbb_load_members for select to authenticated
  using (user_id = (select auth.uid()));

create or replace function public.bbb_load_is_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bbb_owners where user_id = (select auth.uid()));
$$;
create or replace function public.bbb_load_is_company_admin(company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.bbb_load_is_owner() or exists (
    select 1 from public.bbb_load_members
    where user_id = (select auth.uid()) and company_id = company and role = 'admin'
  );
$$;
create or replace function public.bbb_load_is_company_member(company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.bbb_load_is_owner() or exists (
    select 1 from public.bbb_load_members where user_id = (select auth.uid()) and company_id = company
  );
$$;
revoke all on function public.bbb_load_is_owner() from public, anon, authenticated;
revoke all on function public.bbb_load_is_company_admin(uuid) from public, anon, authenticated;
revoke all on function public.bbb_load_is_company_member(uuid) from public, anon, authenticated;
grant execute on function public.bbb_load_is_owner(), public.bbb_load_is_company_admin(uuid),
  public.bbb_load_is_company_member(uuid) to authenticated;

drop policy if exists bbb_load_company_member_read on public.bbb_load_companies;
create policy bbb_load_company_member_read on public.bbb_load_companies for select to authenticated
  using (public.bbb_load_is_company_member(id));
drop policy if exists bbb_load_crew_admin_read on public.bbb_load_crew;
create policy bbb_load_crew_admin_read on public.bbb_load_crew for select to authenticated
  using (public.bbb_load_is_company_admin(company_id) or exists (
    select 1 from public.bbb_load_members
    where user_id = (select auth.uid()) and crew_id = bbb_load_crew.id
  ));
drop policy if exists bbb_load_crew_admin_insert on public.bbb_load_crew;
create policy bbb_load_crew_admin_insert on public.bbb_load_crew for insert to authenticated
  with check (public.bbb_load_is_company_admin(company_id));

create table if not exists public.bbb_load_records (
  id uuid primary key,
  company_id uuid not null references public.bbb_load_companies(id),
  crew_id uuid not null,
  submitted_by uuid not null references auth.users(id),
  load_date date not null,
  load_number integer not null check (load_number > 0),
  driver_name text not null,
  truck_number text not null,
  pid text not null check (char_length(pid) between 1 and 10 and length(btrim(pid)) > 0),
  pickup_destination text not null check (length(btrim(pickup_destination)) between 1 and 500),
  dropoff_destination text not null check (length(btrim(dropoff_destination)) between 1 and 500),
  pickup_time time not null,
  dropoff_time time not null,
  material text not null check (length(btrim(material)) between 1 and 200),
  created_at timestamptz not null default now(),
  foreign key (crew_id, company_id) references public.bbb_load_crew(id, company_id),
  unique (company_id, crew_id, load_date, load_number)
);
create index if not exists bbb_load_records_history_idx on public.bbb_load_records (company_id, load_date, crew_id, pid, load_number);
alter table public.bbb_load_records enable row level security;
revoke all on public.bbb_load_records from public, anon, authenticated;
grant select on public.bbb_load_records to authenticated;
drop policy if exists bbb_load_records_admin_read on public.bbb_load_records;
create policy bbb_load_records_admin_read on public.bbb_load_records for select to authenticated
  using (public.bbb_load_is_company_admin(company_id));

create table if not exists public.bbb_load_day_counters (
  company_id uuid not null,
  crew_id uuid not null,
  load_date date not null,
  last_number integer not null check (last_number > 0),
  primary key (company_id, crew_id, load_date),
  foreign key (crew_id, company_id) references public.bbb_load_crew(id, company_id)
);
alter table public.bbb_load_day_counters enable row level security;
revoke all on public.bbb_load_day_counters from public, anon, authenticated;

create or replace function public.bbb_load_submit(
  p_request_id uuid, p_company_id uuid, p_crew_id uuid, p_date date, p_pid text,
  p_pickup_destination text, p_dropoff_destination text, p_pickup_time time, p_dropoff_time time, p_material text
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_crew public.bbb_load_crew%rowtype;
  v_existing public.bbb_load_records%rowtype;
  v_number integer;
begin
  if (select auth.uid()) is null then raise exception 'Sign in is required' using errcode = '42501'; end if;
  if p_request_id is null or p_company_id is null or p_crew_id is null or p_date is null
    or p_pid is null or char_length(p_pid) not between 1 and 10 or length(btrim(p_pid)) = 0
    or p_pickup_destination is null or length(btrim(p_pickup_destination)) not between 1 and 500
    or p_dropoff_destination is null or length(btrim(p_dropoff_destination)) not between 1 and 500
    or p_pickup_time is null or p_dropoff_time is null
    or p_material is null or length(btrim(p_material)) not between 1 and 200 then
    raise exception 'Enter valid load details' using errcode = '22023';
  end if;
  if not public.bbb_load_is_company_admin(p_company_id) and not exists (
    select 1 from public.bbb_load_members where user_id = (select auth.uid())
      and role = 'driver' and company_id = p_company_id and crew_id = p_crew_id
  ) then raise exception 'You cannot submit a load for this driver' using errcode = '42501'; end if;
  select * into v_crew from public.bbb_load_crew where id = p_crew_id and company_id = p_company_id;
  if not found then raise exception 'Driver not found for this company' using errcode = '22023'; end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_request_id::text, 0));
  select * into v_existing from public.bbb_load_records where id = p_request_id;
  if found then
    if v_existing.submitted_by is distinct from (select auth.uid())
      or v_existing.company_id is distinct from p_company_id or v_existing.crew_id is distinct from p_crew_id
      or v_existing.load_date is distinct from p_date or v_existing.pid is distinct from p_pid
      or v_existing.pickup_destination is distinct from btrim(p_pickup_destination)
      or v_existing.dropoff_destination is distinct from btrim(p_dropoff_destination)
      or v_existing.pickup_time is distinct from p_pickup_time or v_existing.dropoff_time is distinct from p_dropoff_time
      or v_existing.material is distinct from btrim(p_material) then
      raise exception 'This request was already used for a different load' using errcode = '22023';
    end if;
    return v_existing.load_number;
  end if;
  insert into public.bbb_load_day_counters (company_id, crew_id, load_date, last_number)
    values (p_company_id, p_crew_id, p_date, 1)
    on conflict (company_id, crew_id, load_date)
    do update set last_number = public.bbb_load_day_counters.last_number + 1
    returning last_number into v_number;
  insert into public.bbb_load_records (id, company_id, crew_id, submitted_by, load_date, load_number,
    driver_name, truck_number, pid, pickup_destination, dropoff_destination, pickup_time, dropoff_time, material)
    values (p_request_id, p_company_id, p_crew_id, (select auth.uid()), p_date, v_number,
      concat_ws(' ', v_crew.first_name, v_crew.last_name), v_crew.truck_number, p_pid,
      btrim(p_pickup_destination), btrim(p_dropoff_destination), p_pickup_time, p_dropoff_time, btrim(p_material));
  return v_number;
end;
$$;
revoke all on function public.bbb_load_submit(uuid, uuid, uuid, date, text, text, text, time, time, text)
  from public, anon, authenticated;
grant execute on function public.bbb_load_submit(uuid, uuid, uuid, date, text, text, text, time, time, text)
  to authenticated;

-- Source: supabase/bbb_load_account_provisioning.sql
-- Preparation only. Apply after bbb_load_workflow.sql, together with the
-- matching bbb-load-accounts function deployment, after security review.

do $$ begin
  if pg_catalog.to_regclass('public.bbb_load_item_archive_events') is not null then
    raise exception 'Do not reapply account provisioning after the item archive migration';
  end if;
end $$;

create or replace function public.bbb_load_provision_member(
  p_actor uuid, p_user uuid, p_company uuid, p_role text, p_crew uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_owner boolean := false;
begin
  if p_actor is null or p_user is null or p_company is null
    or p_role is null or p_role not in ('admin', 'driver')
    or (p_role = 'admin' and p_crew is not null)
    or (p_role = 'driver' and p_crew is null) then
    raise exception 'Invalid account details' using errcode = '22023';
  end if;

  perform 1 from public.bbb_owners where user_id = p_actor for share;
  v_owner := found;
  if not v_owner then
    perform 1 from public.bbb_load_members
      where user_id = p_actor and company_id = p_company and role = 'admin'
      for share;
    if not found or p_role <> 'driver' then
      raise exception 'Cannot create this account' using errcode = '42501';
    end if;
  end if;

  perform 1 from public.bbb_load_companies where id = p_company for share;
  if not found then raise exception 'Company not found' using errcode = '22023'; end if;
  if p_role = 'driver' then
    perform 1 from public.bbb_load_crew
      where id = p_crew and company_id = p_company for share;
    if not found then raise exception 'Crew profile not found' using errcode = '22023'; end if;
  end if;

  insert into public.bbb_load_members (user_id, company_id, role, crew_id)
  values (p_user, p_company, p_role, p_crew);
end;
$$;
revoke all on function public.bbb_load_provision_member(uuid, uuid, uuid, text, uuid)
  from public, anon, authenticated;
grant execute on function public.bbb_load_provision_member(uuid, uuid, uuid, text, uuid)
  to service_role;
revoke insert on public.bbb_load_members from service_role;


-- Source: supabase/bbb_load_history_archive.sql
-- Apply after bbb_load_workflow.sql in the Five Star project.

create table if not exists public.bbb_load_archive_owner (
  singleton boolean primary key default true check (singleton),
  user_id uuid not null unique references public.bbb_owners(user_id)
);
alter table public.bbb_load_archive_owner enable row level security;
revoke all on public.bbb_load_archive_owner from public, anon, authenticated;

create or replace function public.bbb_load_is_archive_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.bbb_load_archive_owner
    where user_id = (select auth.uid())) and public.bbb_load_is_owner();
$$;
revoke all on function public.bbb_load_is_archive_owner() from public, anon, authenticated;
grant execute on function public.bbb_load_is_archive_owner() to authenticated;

alter table public.bbb_load_records
  add column if not exists archived_at timestamptz,
  add column if not exists archived_by uuid references auth.users(id);

create table if not exists public.bbb_load_history_archive_events (
  id bigint generated always as identity primary key,
  load_id uuid not null references public.bbb_load_records(id),
  actor_id uuid not null references auth.users(id),
  archived boolean not null,
  created_at timestamptz not null default now()
);
alter table public.bbb_load_history_archive_events enable row level security;
revoke all on public.bbb_load_history_archive_events from public, anon, authenticated;
grant select on public.bbb_load_history_archive_events to authenticated;
drop policy if exists bbb_load_history_archive_owner_read on public.bbb_load_history_archive_events;
create policy bbb_load_history_archive_owner_read on public.bbb_load_history_archive_events
  for select to authenticated using (public.bbb_load_is_archive_owner());

drop policy if exists bbb_load_records_admin_read on public.bbb_load_records;
create policy bbb_load_records_admin_read on public.bbb_load_records
  for select to authenticated
  using (public.bbb_load_is_archive_owner() or (archived_at is null and public.bbb_load_is_company_admin(company_id)));

create or replace function public.bbb_load_set_history_archived(p_load_id uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not public.bbb_load_is_archive_owner() then
    raise exception 'Designated BBB owner access is required' using errcode = '42501';
  end if;
  if p_load_id is null or p_archived is null then
    raise exception 'A load and archive action are required' using errcode = '22023';
  end if;

  update public.bbb_load_records
  set archived_at = case when p_archived then now() else null end,
      archived_by = case when p_archived then (select auth.uid()) else null end
  where id = p_load_id and (archived_at is not null) is distinct from p_archived;
  if not found then
    raise exception 'Load not found or archive status already changed' using errcode = 'P0002';
  end if;
  insert into public.bbb_load_history_archive_events(load_id, actor_id, archived)
  values (p_load_id, (select auth.uid()), p_archived);
end;
$$;
revoke all on function public.bbb_load_set_history_archived(uuid, boolean) from public, anon, authenticated;
grant execute on function public.bbb_load_set_history_archived(uuid, boolean) to authenticated;


-- Source: supabase/bbb_load_item_archive.sql
-- Draft only. Apply once after bbb_load_history_archive.sql and
-- bbb_load_account_provisioning.sql, with the matching function and UI.

alter table public.bbb_load_companies add column if not exists archived_at timestamptz;
alter table public.bbb_load_crew add column if not exists archived_at timestamptz;
alter table public.bbb_load_members add column if not exists archived_at timestamptz;

create table if not exists public.bbb_load_item_archive_events (
  id bigint generated always as identity primary key,
  item_type text not null check (item_type in ('company', 'crew', 'user')),
  item_id uuid not null,
  company_id uuid not null references public.bbb_load_companies(id),
  actor_id uuid not null references auth.users(id),
  archived boolean not null,
  created_at timestamptz not null default now()
);
alter table public.bbb_load_item_archive_events enable row level security;
revoke all on public.bbb_load_item_archive_events from public, anon, authenticated;
grant select on public.bbb_load_item_archive_events to authenticated;
create policy bbb_load_item_archive_events_owner on public.bbb_load_item_archive_events
  for select to authenticated using (public.bbb_load_is_owner());

-- Every operation which creates access, submits a load, or changes archive
-- state takes the same transaction lock before checking authorization.
create or replace function public.bbb_load_lock_items()
returns void language sql volatile security definer set search_path = '' as $$
  select pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('bbb_load_items', 0));
$$;
revoke all on function public.bbb_load_lock_items() from public, anon, authenticated, service_role;

create or replace function public.bbb_load_active_member(p_user uuid, p_company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.bbb_load_members m
    join public.bbb_load_companies c on c.id = m.company_id
    left join public.bbb_load_crew cr on cr.id = m.crew_id and cr.company_id = m.company_id
    where m.user_id = p_user and m.company_id = p_company and m.archived_at is null
      and c.archived_at is null and (m.role = 'admin' or cr.archived_at is null and cr.id is not null)
  );
$$;
revoke all on function public.bbb_load_active_member(uuid, uuid) from public, anon, authenticated;

create or replace function public.bbb_load_is_company_admin(company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.bbb_load_is_owner() or (
    public.bbb_load_active_member((select auth.uid()), company) and exists (
      select 1 from public.bbb_load_members m
      where m.user_id = (select auth.uid()) and m.company_id = company and m.role = 'admin'
    )
  );
$$;
create or replace function public.bbb_load_is_company_member(company uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select public.bbb_load_is_owner() or public.bbb_load_active_member((select auth.uid()), company);
$$;

drop policy if exists bbb_load_members_self on public.bbb_load_members;
create policy bbb_load_members_self on public.bbb_load_members for select to authenticated
  using (user_id = (select auth.uid()) and public.bbb_load_is_company_member(company_id));

drop policy if exists bbb_load_crew_admin_read on public.bbb_load_crew;
create policy bbb_load_crew_admin_read on public.bbb_load_crew for select to authenticated
  using (public.bbb_load_is_company_admin(company_id) or (
    archived_at is null and public.bbb_load_is_company_member(company_id) and exists (
      select 1 from public.bbb_load_members
      where user_id = (select auth.uid()) and crew_id = bbb_load_crew.id
    )
  ));

-- Owner policies from bbb_load_companies.sql otherwise allow crew insertion
-- even into archived companies. The trigger also serializes admin inserts.
create or replace function public.bbb_load_guard_crew_insert()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform public.bbb_load_lock_items();
  if (select auth.uid()) is null or not public.bbb_load_is_company_admin(new.company_id)
    or not exists (select 1 from public.bbb_load_companies where id = new.company_id and archived_at is null) then
    raise exception 'Active company administrator access is required' using errcode = '42501';
  end if;
  return new;
end;
$$;
revoke all on function public.bbb_load_guard_crew_insert() from public, anon, authenticated;
create trigger bbb_load_guard_crew_insert before insert on public.bbb_load_crew
  for each row execute function public.bbb_load_guard_crew_insert();

create or replace function public.bbb_load_provision_member(
  p_actor uuid, p_user uuid, p_company uuid, p_role text, p_crew uuid
) returns void language plpgsql security definer set search_path = '' as $$
declare
  v_owner boolean;
begin
  if p_actor is null or p_user is null or p_company is null
    or p_role is null or p_role not in ('admin', 'driver')
    or (p_role = 'admin' and p_crew is not null)
    or (p_role = 'driver' and p_crew is null) then
    raise exception 'Invalid account details' using errcode = '22023';
  end if;
  perform public.bbb_load_lock_items();
  select exists (select 1 from public.bbb_owners where user_id = p_actor) into v_owner;
  if not v_owner and (p_role <> 'driver'
    or not public.bbb_load_active_member(p_actor, p_company)
    or not exists (select 1 from public.bbb_load_members
      where user_id = p_actor and company_id = p_company and role = 'admin')) then
    raise exception 'Cannot create this account' using errcode = '42501';
  end if;
  if exists (select 1 from public.bbb_owners where user_id = p_user)
    or not exists (select 1 from public.bbb_load_companies where id = p_company and archived_at is null)
    or (p_role = 'driver' and not exists (select 1 from public.bbb_load_crew
      where id = p_crew and company_id = p_company and archived_at is null)) then
    raise exception 'Active company and crew are required' using errcode = '22023';
  end if;
  insert into public.bbb_load_members (user_id, company_id, role, crew_id)
    values (p_user, p_company, p_role, p_crew);
end;
$$;

-- Keep the existing load validation and idempotency implementation private.
alter function public.bbb_load_submit(uuid, uuid, uuid, date, text, text, text, time, time, text)
  rename to bbb_load_submit_before_item_archive;
revoke all on function public.bbb_load_submit_before_item_archive(uuid, uuid, uuid, date, text, text, text, time, time, text)
  from public, anon, authenticated, service_role;
create function public.bbb_load_submit(
  p_request_id uuid, p_company_id uuid, p_crew_id uuid, p_date date, p_pid text,
  p_pickup_destination text, p_dropoff_destination text, p_pickup_time time, p_dropoff_time time, p_material text
) returns integer language plpgsql security definer set search_path = '' as $$
begin
  perform public.bbb_load_lock_items();
  if (select auth.uid()) is null
    or not exists (select 1 from public.bbb_load_companies where id = p_company_id and archived_at is null)
    or not exists (select 1 from public.bbb_load_crew
      where id = p_crew_id and company_id = p_company_id and archived_at is null)
    or not (public.bbb_load_is_company_admin(p_company_id) or (
      public.bbb_load_active_member((select auth.uid()), p_company_id)
      and exists (select 1 from public.bbb_load_members where user_id = (select auth.uid())
        and role = 'driver' and company_id = p_company_id and crew_id = p_crew_id)
    )) then
    raise exception 'Active Load Log access is required' using errcode = '42501';
  end if;
  return public.bbb_load_submit_before_item_archive(p_request_id, p_company_id, p_crew_id, p_date,
    p_pid, p_pickup_destination, p_dropoff_destination, p_pickup_time, p_dropoff_time, p_material);
end;
$$;
revoke all on function public.bbb_load_submit(uuid, uuid, uuid, date, text, text, text, time, time, text)
  from public, anon, authenticated;
grant execute on function public.bbb_load_submit(uuid, uuid, uuid, date, text, text, text, time, time, text)
  to authenticated;

create or replace function public.bbb_load_list_members(p_company uuid)
returns table (user_id uuid, role text, crew_id uuid, username text, archived_at timestamptz, effective_active boolean, owner_account boolean)
language plpgsql security definer set search_path = '' as $$
begin
  if (select auth.uid()) is null or not public.bbb_load_is_company_admin(p_company) then
    raise exception 'Company administrator access is required' using errcode = '42501';
  end if;
  return query select m.user_id, m.role, m.crew_id,
    case when u.email ~ '^(6[1-9a-f]|7[0-9a]|3[0-9]|2[de]|5f){3,32}@login[.]bbblog[.]invalid$'
      then pg_catalog.convert_from(pg_catalog.decode(pg_catalog.split_part(u.email, '@', 1), 'hex'), 'UTF8')
      else m.user_id::text end, m.archived_at, public.bbb_load_active_member(m.user_id, m.company_id),
    exists (select 1 from public.bbb_owners o where o.user_id = m.user_id)
    from public.bbb_load_members m join auth.users u on u.id = m.user_id
    where m.company_id = p_company and (public.bbb_load_is_owner() or m.role = 'driver')
    order by m.role, m.user_id;
end;
$$;
revoke all on function public.bbb_load_list_members(uuid) from public, anon, authenticated;
grant execute on function public.bbb_load_list_members(uuid) to authenticated;

create or replace function public.bbb_load_set_item_archived(p_type text, p_id uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_company uuid;
  v_role text;
  v_crew uuid;
  v_changed integer;
begin
  if (select auth.uid()) is null or p_type is null or p_type not in ('company', 'crew', 'user')
    or p_id is null or p_archived is null then
    raise exception 'An item and archive action are required' using errcode = '22023';
  end if;
  perform public.bbb_load_lock_items();
  if p_type = 'company' then
    v_company := p_id;
    if not public.bbb_load_is_owner() then
      raise exception 'Owner access is required' using errcode = '42501';
    end if;
    if p_archived and exists (select 1 from public.bbb_load_members m
      join public.bbb_owners o on o.user_id = m.user_id where m.company_id = p_id) then
      raise exception 'A BBB owner is linked to this company' using errcode = '42501';
    end if;
    update public.bbb_load_companies set archived_at = case when p_archived then now() else null end
      where id = p_id and (archived_at is not null) is distinct from p_archived;
  elsif p_type = 'crew' then
    select company_id into v_company from public.bbb_load_crew where id = p_id;
    if v_company is null or not public.bbb_load_is_company_admin(v_company)
      or not exists (select 1 from public.bbb_load_companies where id = v_company and archived_at is null) then
      raise exception 'Active company administrator access is required' using errcode = '42501';
    end if;
    if p_archived and exists (select 1 from public.bbb_load_members m
      join public.bbb_owners o on o.user_id = m.user_id where m.crew_id = p_id) then
      raise exception 'A BBB owner is linked to this crew profile' using errcode = '42501';
    end if;
    update public.bbb_load_crew set archived_at = case when p_archived then now() else null end
      where id = p_id and (archived_at is not null) is distinct from p_archived;
  else
    select company_id, role, crew_id into v_company, v_role, v_crew
      from public.bbb_load_members where user_id = p_id;
    if v_company is null or not public.bbb_load_is_company_admin(v_company)
      or (not public.bbb_load_is_owner() and v_role <> 'driver')
      or exists (select 1 from public.bbb_owners where user_id = p_id)
      or not exists (select 1 from public.bbb_load_companies where id = v_company and archived_at is null)
      or (not p_archived and v_crew is not null and not exists (
        select 1 from public.bbb_load_crew where id = v_crew and company_id = v_company and archived_at is null)) then
      raise exception 'Cannot change this account' using errcode = '42501';
    end if;
    update public.bbb_load_members set archived_at = case when p_archived then now() else null end
      where user_id = p_id and (archived_at is not null) is distinct from p_archived;
  end if;
  get diagnostics v_changed = row_count;
  if v_changed <> 1 then raise exception 'Item not found or archive status already changed' using errcode = 'P0002'; end if;
  insert into public.bbb_load_item_archive_events (item_type, item_id, company_id, actor_id, archived)
    values (p_type, p_id, v_company, (select auth.uid()), p_archived);
end;
$$;
revoke all on function public.bbb_load_set_item_archived(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.bbb_load_set_item_archived(text, uuid, boolean) to authenticated;

commit;
