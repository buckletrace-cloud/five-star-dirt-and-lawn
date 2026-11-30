-- Ground Breakers equipment inventory and work orders. Requires the staff, crew and customers drafts.
--  * Only managers (owner, foreman, admin) can see or change equipment and work orders.
--  * Work orders are numbered from 1001 and are Open, In-Progress or Closed.
--  * Each work order gets a matching invoice number (WO 1001 -> INV-1001) and an optional quoted dollar amount.
--  * A work order can link one customer (its name/phone/email/address are copied in and stay editable),
--    an optional PID, any number of equipment items and any number of crew members.
begin;

create table public.ground_breakers_equipment (
  id uuid primary key default gen_random_uuid(),
  unit text not null default '' check (length(unit) <= 60),
  type text not null check (length(btrim(type)) between 1 and 100),
  make text not null default '' check (length(make) <= 100),
  model text not null default '' check (length(model) <= 100),
  year integer check (year between 1900 and 2100),
  serial text not null default '' check (length(serial) <= 100),
  status text not null default 'Available' check (status in ('Available', 'In Use', 'Down for Repair', 'Retired')),
  notes text not null default '' check (length(notes) <= 10000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ground_breakers_work_orders (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity (start with 1001) unique,
  invoice_number text unique,
  quote_amount numeric(12, 2) check (quote_amount between 0 and 99999999.99),
  status text not null default 'Open' check (status in ('Open', 'In-Progress', 'Closed')),
  customer_id uuid references public.ground_breakers_customers(id) on delete set null,
  customer_name text not null default '' check (length(customer_name) <= 200),
  customer_phone text not null default '' check (length(customer_phone) <= 100),
  customer_email text not null default '' check (length(customer_email) <= 254),
  address text not null default '' check (length(address) <= 500),
  pid text not null default '' check (char_length(pid) <= 10),
  work text not null check (length(btrim(work)) between 1 and 10000),
  notes text not null default '' check (length(notes) <= 10000),
  scheduled_date date,
  created_at timestamptz not null default now(),
  created_by uuid references public.ground_breakers_staff_access(user_id),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);
create table public.ground_breakers_work_order_equipment (
  work_order_id uuid not null references public.ground_breakers_work_orders(id) on delete cascade,
  equipment_id uuid not null references public.ground_breakers_equipment(id) on delete cascade,
  primary key (work_order_id, equipment_id)
);
create table public.ground_breakers_work_order_crew (
  work_order_id uuid not null references public.ground_breakers_work_orders(id) on delete cascade,
  crew_id uuid not null references public.ground_breakers_crew(id) on delete cascade,
  primary key (work_order_id, crew_id)
);

alter table public.ground_breakers_equipment enable row level security;
alter table public.ground_breakers_work_orders enable row level security;
alter table public.ground_breakers_work_order_equipment enable row level security;
alter table public.ground_breakers_work_order_crew enable row level security;
revoke all on public.ground_breakers_equipment, public.ground_breakers_work_orders,
  public.ground_breakers_work_order_equipment, public.ground_breakers_work_order_crew from public, anon, authenticated;
grant select on public.ground_breakers_equipment, public.ground_breakers_work_orders,
  public.ground_breakers_work_order_equipment, public.ground_breakers_work_order_crew to authenticated;
create policy ground_breakers_equipment_read on public.ground_breakers_equipment for select to authenticated
  using ((select public.ground_breakers_staff_role()) in ('owner', 'foreman', 'admin'));
create policy ground_breakers_work_orders_read on public.ground_breakers_work_orders for select to authenticated
  using ((select public.ground_breakers_staff_role()) in ('owner', 'foreman', 'admin'));
create policy ground_breakers_work_order_equipment_read on public.ground_breakers_work_order_equipment for select to authenticated
  using ((select public.ground_breakers_staff_role()) in ('owner', 'foreman', 'admin'));
create policy ground_breakers_work_order_crew_read on public.ground_breakers_work_order_crew for select to authenticated
  using ((select public.ground_breakers_staff_role()) in ('owner', 'foreman', 'admin'));

create function public.ground_breakers_require_manager(p_actor uuid)
returns void language plpgsql stable security definer set search_path = ''
as $$
begin
  perform 1 from public.ground_breakers_staff_access
  where user_id = p_actor and active and not must_change_password and role in ('owner', 'foreman', 'admin');
  if not found then raise exception 'Access denied' using errcode = '42501'; end if;
end;
$$;
revoke all on function public.ground_breakers_require_manager(uuid) from public, anon, authenticated;

create function public.ground_breakers_save_equipment(p_actor uuid, p_id uuid, p_unit text, p_type text, p_make text,
  p_model text, p_year integer, p_serial text, p_status text, p_notes text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare saved uuid;
begin
  perform public.ground_breakers_require_manager(p_actor);
  if p_id is null then
    insert into public.ground_breakers_equipment(unit, type, make, model, year, serial, status, notes)
    values (btrim(coalesce(p_unit, '')), btrim(p_type), btrim(coalesce(p_make, '')), btrim(coalesce(p_model, '')), p_year,
      btrim(coalesce(p_serial, '')), coalesce(p_status, 'Available'), coalesce(p_notes, ''))
    returning id into saved;
  else
    update public.ground_breakers_equipment set unit = btrim(coalesce(p_unit, '')), type = btrim(p_type),
      make = btrim(coalesce(p_make, '')), model = btrim(coalesce(p_model, '')), year = p_year,
      serial = btrim(coalesce(p_serial, '')), status = p_status, notes = coalesce(p_notes, ''), updated_at = now()
      where id = p_id returning id into saved;
    if saved is null then raise exception 'Equipment not found' using errcode = 'P0002'; end if;
  end if;
  return saved;
end;
$$;

-- Saves a work order and replaces its equipment and crew lists in one step.
create function public.ground_breakers_save_work_order(p_actor uuid, p_id uuid, p_status text, p_customer uuid,
  p_customer_name text, p_customer_phone text, p_customer_email text, p_address text, p_pid text, p_work text,
  p_notes text, p_scheduled date, p_equipment uuid[], p_crew uuid[], p_quote numeric)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare saved uuid;
begin
  perform public.ground_breakers_require_manager(p_actor);
  if p_customer is not null and not exists (select 1 from public.ground_breakers_customers where id = p_customer) then
    raise exception 'Customer not found' using errcode = 'P0002';
  end if;
  if p_id is null then
    insert into public.ground_breakers_work_orders(status, customer_id, customer_name, customer_phone, customer_email,
      address, pid, work, notes, scheduled_date, created_by, closed_at, quote_amount)
    values (coalesce(p_status, 'Open'), p_customer, btrim(coalesce(p_customer_name, '')), btrim(coalesce(p_customer_phone, '')),
      btrim(coalesce(p_customer_email, '')), btrim(coalesce(p_address, '')), btrim(coalesce(p_pid, '')), btrim(p_work),
      coalesce(p_notes, ''), p_scheduled, p_actor, case when p_status = 'Closed' then now() end, p_quote)
    returning id into saved;
    update public.ground_breakers_work_orders set invoice_number = 'INV-' || number where id = saved;
  else
    update public.ground_breakers_work_orders set status = p_status, customer_id = p_customer,
      customer_name = btrim(coalesce(p_customer_name, '')), customer_phone = btrim(coalesce(p_customer_phone, '')),
      customer_email = btrim(coalesce(p_customer_email, '')), address = btrim(coalesce(p_address, '')),
      pid = btrim(coalesce(p_pid, '')), work = btrim(p_work), notes = coalesce(p_notes, ''), scheduled_date = p_scheduled,
      quote_amount = p_quote,
      updated_at = now(), closed_at = case when p_status = 'Closed' then coalesce(closed_at, now()) end
      where id = p_id returning id into saved;
    if saved is null then raise exception 'Work order not found' using errcode = 'P0002'; end if;
  end if;
  delete from public.ground_breakers_work_order_equipment where work_order_id = saved;
  insert into public.ground_breakers_work_order_equipment(work_order_id, equipment_id)
    select saved, e from unnest(coalesce(p_equipment, '{}')) as e group by e;
  delete from public.ground_breakers_work_order_crew where work_order_id = saved;
  insert into public.ground_breakers_work_order_crew(work_order_id, crew_id)
    select saved, c from unnest(coalesce(p_crew, '{}')) as c group by c;
  return saved;
end;
$$;

create function public.ground_breakers_set_work_order_status(p_actor uuid, p_id uuid, p_status text)
returns text language plpgsql security definer set search_path = ''
as $$
begin
  perform public.ground_breakers_require_manager(p_actor);
  if p_status is null or p_status not in ('Open', 'In-Progress', 'Closed') then
    raise exception 'Invalid status' using errcode = '22023';
  end if;
  update public.ground_breakers_work_orders set status = p_status, updated_at = now(),
    closed_at = case when p_status = 'Closed' then coalesce(closed_at, now()) end
    where id = p_id;
  if not found then raise exception 'Work order not found' using errcode = 'P0002'; end if;
  return p_status;
end;
$$;

revoke all on function public.ground_breakers_save_equipment(uuid, uuid, text, text, text, text, integer, text, text, text),
  public.ground_breakers_save_work_order(uuid, uuid, text, uuid, text, text, text, text, text, text, text, date, uuid[], uuid[], numeric),
  public.ground_breakers_set_work_order_status(uuid, uuid, text) from public, anon, authenticated;
grant execute on function public.ground_breakers_save_equipment(uuid, uuid, text, text, text, text, integer, text, text, text),
  public.ground_breakers_save_work_order(uuid, uuid, text, uuid, text, text, text, text, text, text, text, date, uuid[], uuid[], numeric),
  public.ground_breakers_set_work_order_status(uuid, uuid, text) to service_role;

commit;
