-- Apply in the Five Star project after bbb_load_companies.sql.
begin;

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
  foreign key (crew_id, company_id) references public.bbb_load_crew(id, company_id)
);
-- Drivers need a crew profile; admin logins may also be linked to one.
do $$ begin
  if exists (select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.bbb_load_members'::regclass and conname = 'bbb_load_members_check') then
    alter table public.bbb_load_members drop constraint bbb_load_members_check;
  end if;
  if not exists (select 1 from pg_catalog.pg_constraint
    where conrelid = 'public.bbb_load_members'::regclass and conname = 'bbb_load_members_role_crew') then
    alter table public.bbb_load_members add constraint bbb_load_members_role_crew
      check ((role = 'driver' and crew_id is not null) or role = 'admin');
  end if;
end $$;
alter table public.bbb_load_members enable row level security;
revoke all on public.bbb_load_members from public, anon, authenticated;
grant select on public.bbb_load_members to authenticated;
grant select, insert on public.bbb_load_members to service_role;
grant update (role) on public.bbb_load_members to service_role;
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

-- Crew profiles carry the role used for their login: Truck Driver or Admin.
do $$ begin
  if not exists (select 1 from pg_catalog.pg_attribute
    where attrelid = 'public.bbb_load_crew'::regclass and attname = 'role' and not attisdropped) then
    alter table public.bbb_load_crew add column role text not null default 'driver'
      check (role in ('driver', 'admin'));
  end if;
end $$;
grant update (first_name, last_name, truck_number, dot_number, phone, role)
  on public.bbb_load_crew to authenticated;
drop policy if exists bbb_load_crew_admin_update on public.bbb_load_crew;
create policy bbb_load_crew_admin_update on public.bbb_load_crew for update to authenticated
  using (public.bbb_load_is_company_admin(company_id))
  with check (public.bbb_load_is_company_admin(company_id));

-- Company admins can see which crew profiles already have logins.
drop policy if exists bbb_load_members_company_admin_read on public.bbb_load_members;
create policy bbb_load_members_company_admin_read on public.bbb_load_members for select to authenticated
  using (public.bbb_load_is_company_admin(company_id));

-- Company material, cell, and PID lists feed the Log Load dropdowns.
create table if not exists public.bbb_load_materials (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.bbb_load_companies(id) on delete restrict,
  name text not null check (length(btrim(name)) between 1 and 200),
  created_at timestamptz not null default now(),
  unique (company_id, name)
);
create table if not exists public.bbb_load_cells (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.bbb_load_companies(id) on delete restrict,
  cell text not null check (length(btrim(cell)) between 1 and 50),
  created_at timestamptz not null default now(),
  unique (company_id, cell)
);
create table if not exists public.bbb_load_pids (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.bbb_load_companies(id) on delete restrict,
  pid text not null check (char_length(pid) between 1 and 10 and length(btrim(pid)) > 0),
  created_at timestamptz not null default now(),
  unique (company_id, pid)
);
alter table public.bbb_load_materials enable row level security;
alter table public.bbb_load_cells enable row level security;
alter table public.bbb_load_pids enable row level security;
revoke all on public.bbb_load_materials, public.bbb_load_cells, public.bbb_load_pids from public, anon, authenticated;
grant select, insert on public.bbb_load_materials, public.bbb_load_cells, public.bbb_load_pids to authenticated;
drop policy if exists bbb_load_materials_member_read on public.bbb_load_materials;
create policy bbb_load_materials_member_read on public.bbb_load_materials for select to authenticated
  using (public.bbb_load_is_company_member(company_id));
drop policy if exists bbb_load_materials_admin_insert on public.bbb_load_materials;
create policy bbb_load_materials_admin_insert on public.bbb_load_materials for insert to authenticated
  with check (public.bbb_load_is_company_admin(company_id));
drop policy if exists bbb_load_cells_member_read on public.bbb_load_cells;
create policy bbb_load_cells_member_read on public.bbb_load_cells for select to authenticated
  using (public.bbb_load_is_company_member(company_id));
drop policy if exists bbb_load_cells_admin_insert on public.bbb_load_cells;
create policy bbb_load_cells_admin_insert on public.bbb_load_cells for insert to authenticated
  with check (public.bbb_load_is_company_admin(company_id));
-- Company admins can rename and remove materials and cells. Loads keep the
-- text that was chosen when they were submitted.
grant update (name) on public.bbb_load_materials to authenticated;
grant update (cell) on public.bbb_load_cells to authenticated;
grant delete on public.bbb_load_materials, public.bbb_load_cells to authenticated;
drop policy if exists bbb_load_materials_admin_update on public.bbb_load_materials;
create policy bbb_load_materials_admin_update on public.bbb_load_materials for update to authenticated
  using (public.bbb_load_is_company_admin(company_id))
  with check (public.bbb_load_is_company_admin(company_id));
drop policy if exists bbb_load_materials_admin_delete on public.bbb_load_materials;
create policy bbb_load_materials_admin_delete on public.bbb_load_materials for delete to authenticated
  using (public.bbb_load_is_company_admin(company_id));
drop policy if exists bbb_load_cells_admin_update on public.bbb_load_cells;
create policy bbb_load_cells_admin_update on public.bbb_load_cells for update to authenticated
  using (public.bbb_load_is_company_admin(company_id))
  with check (public.bbb_load_is_company_admin(company_id));
drop policy if exists bbb_load_cells_admin_delete on public.bbb_load_cells;
create policy bbb_load_cells_admin_delete on public.bbb_load_cells for delete to authenticated
  using (public.bbb_load_is_company_admin(company_id));
drop policy if exists bbb_load_pids_member_read on public.bbb_load_pids;
create policy bbb_load_pids_member_read on public.bbb_load_pids for select to authenticated
  using (public.bbb_load_is_company_member(company_id));
drop policy if exists bbb_load_pids_admin_insert on public.bbb_load_pids;
create policy bbb_load_pids_admin_insert on public.bbb_load_pids for insert to authenticated
  with check (public.bbb_load_is_company_admin(company_id));
drop policy if exists bbb_load_pids_admin_update on public.bbb_load_pids;
create policy bbb_load_pids_admin_update on public.bbb_load_pids for update to authenticated
  using (public.bbb_load_is_company_admin(company_id))
  with check (public.bbb_load_is_company_admin(company_id));
drop policy if exists bbb_load_pids_admin_delete on public.bbb_load_pids;
create policy bbb_load_pids_admin_delete on public.bbb_load_pids for delete to authenticated
  using (public.bbb_load_is_company_admin(company_id));
grant update (pid) on public.bbb_load_pids to authenticated;
grant delete on public.bbb_load_pids to authenticated;
-- The bbb-load-accounts function deletes crew profiles without loads along
-- with their logins.
grant delete on public.bbb_load_crew to service_role;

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
  pickup_destination text check (length(btrim(pickup_destination)) between 1 and 500),
  dropoff_destination text check (length(btrim(dropoff_destination)) between 1 and 500),
  pickup_time time not null,
  dropoff_time time not null,
  material text not null check (length(btrim(material)) between 1 and 200),
  cell text check (cell is null or length(btrim(cell)) between 1 and 50),
  created_at timestamptz not null default now(),
  foreign key (crew_id, company_id) references public.bbb_load_crew(id, company_id),
  unique (company_id, crew_id, load_date, load_number)
);
-- Upgrade earlier installs: destinations are no longer collected (the PID identifies
-- the property) and an optional cell number is recorded with each load.
alter table public.bbb_load_records alter column pickup_destination drop not null;
alter table public.bbb_load_records alter column dropoff_destination drop not null;
do $$ begin
  if not exists (select 1 from pg_catalog.pg_attribute
    where attrelid = 'public.bbb_load_records'::regclass and attname = 'cell' and not attisdropped) then
    alter table public.bbb_load_records add column cell text
      check (cell is null or length(btrim(cell)) between 1 and 50);
  end if;
end $$;
create index if not exists bbb_load_records_history_idx on public.bbb_load_records (company_id, load_date, crew_id, pid, load_number);
alter table public.bbb_load_records enable row level security;
revoke all on public.bbb_load_records from public, anon, authenticated;
grant select on public.bbb_load_records to authenticated;
drop policy if exists bbb_load_records_admin_read on public.bbb_load_records;
create policy bbb_load_records_admin_read on public.bbb_load_records for select to authenticated
  using (public.bbb_load_is_company_admin(company_id));
-- Drivers can view and print their own loads.
drop policy if exists bbb_load_records_driver_read on public.bbb_load_records;
create policy bbb_load_records_driver_read on public.bbb_load_records for select to authenticated
  using (exists (select 1 from public.bbb_load_members
    where user_id = (select auth.uid()) and role = 'driver' and crew_id = bbb_load_records.crew_id));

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
-- The bbb-load-accounts function checks for recorded loads and clears day
-- counters when deleting a crew profile.
grant select on public.bbb_load_records to service_role;
grant select, delete on public.bbb_load_day_counters to service_role;

-- The submit function no longer accepts destinations and records an optional cell number.
drop function if exists public.bbb_load_submit(uuid, uuid, uuid, date, text, text, text, time, time, text);
create or replace function public.bbb_load_submit(
  p_request_id uuid, p_company_id uuid, p_crew_id uuid, p_date date, p_pid text,
  p_pickup_time time, p_dropoff_time time, p_material text, p_cell text default null
) returns integer language plpgsql security definer set search_path = '' as $$
declare
  v_crew public.bbb_load_crew%rowtype;
  v_existing public.bbb_load_records%rowtype;
  v_number integer;
  v_cell text := nullif(btrim(coalesce(p_cell, '')), '');
begin
  if (select auth.uid()) is null then raise exception 'Sign in is required' using errcode = '42501'; end if;
  if p_request_id is null or p_company_id is null or p_crew_id is null or p_date is null
    or p_pid is null or char_length(p_pid) not between 1 and 10 or length(btrim(p_pid)) = 0
    or p_pickup_time is null or p_dropoff_time is null
    or p_material is null or length(btrim(p_material)) not between 1 and 200
    or (v_cell is not null and length(v_cell) > 50) then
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
      or v_existing.pickup_time is distinct from p_pickup_time or v_existing.dropoff_time is distinct from p_dropoff_time
      or v_existing.material is distinct from btrim(p_material)
      or v_existing.cell is distinct from v_cell then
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
    driver_name, truck_number, pid, pickup_time, dropoff_time, material, cell)
    values (p_request_id, p_company_id, p_crew_id, (select auth.uid()), p_date, v_number,
      concat_ws(' ', v_crew.first_name, v_crew.last_name), v_crew.truck_number, p_pid,
      p_pickup_time, p_dropoff_time, btrim(p_material), v_cell);
  return v_number;
end;
$$;
revoke all on function public.bbb_load_submit(uuid, uuid, uuid, date, text, time, time, text, text)
  from public, anon, authenticated;
grant execute on function public.bbb_load_submit(uuid, uuid, uuid, date, text, time, time, text, text)
  to authenticated;
commit;
