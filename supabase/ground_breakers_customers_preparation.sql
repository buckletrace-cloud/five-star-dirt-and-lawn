-- Ground Breakers customers. Requires the staff/materials and contact drafts.
--  * Managers (owner, foreman, admin) can see and edit customers; nobody else can.
--  * A customer can be made from a customer-portal message or quote. Each message/quote can
--    become at most one customer, and making a customer marks that message/quote as read.
--  * PID is an optional free-text reference (up to 10 characters, like PIDs elsewhere).
begin;

create table public.ground_breakers_customers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(name) between 1 and 200 and length(btrim(name)) > 0),
  phone text not null default '' check (length(phone) <= 100),
  email text not null default '' check (length(email) <= 254),
  address text not null default '' check (length(address) <= 500),
  pid text not null default '' check (char_length(pid) <= 10),
  notes text not null default '' check (length(notes) <= 10000),
  source_request_id uuid unique references public.ground_breakers_requests(id) on delete set null,
  source_kind text check (source_kind in ('message', 'quote')),
  created_at timestamptz not null default now(),
  created_by uuid references public.ground_breakers_staff_access(user_id),
  updated_at timestamptz not null default now()
);
alter table public.ground_breakers_customers enable row level security;
revoke all on public.ground_breakers_customers from public, anon, authenticated;
grant select on public.ground_breakers_customers to authenticated;
create policy ground_breakers_customers_read on public.ground_breakers_customers for select to authenticated
  using ((select public.ground_breakers_can_read_inbox()));

-- Create (p_id null) or update a customer. p_source_request links a new customer to a message/quote.
create function public.ground_breakers_save_customer(p_actor uuid, p_id uuid, p_source_request uuid,
  p_name text, p_phone text, p_email text, p_address text, p_pid text, p_notes text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare saved uuid; source_kind text;
begin
  perform 1 from public.ground_breakers_staff_access
  where user_id = p_actor and active and not must_change_password and role in ('owner', 'foreman', 'admin') for share;
  if not found then raise exception 'Access denied' using errcode = '42501'; end if;
  if p_name is null or length(btrim(p_name)) = 0 then raise exception 'Name is required' using errcode = '22023'; end if;
  if p_id is not null and p_source_request is not null then raise exception 'Invalid request' using errcode = '22023'; end if;
  if p_source_request is not null then
    select kind into source_kind from public.ground_breakers_requests where id = p_source_request for update;
    if not found then raise exception 'Message or quote not found' using errcode = 'P0002'; end if;
  end if;
  if p_id is null then
    insert into public.ground_breakers_customers(name, phone, email, address, pid, notes, source_request_id, source_kind, created_by)
    values (btrim(p_name), btrim(coalesce(p_phone, '')), btrim(coalesce(p_email, '')), btrim(coalesce(p_address, '')),
      btrim(coalesce(p_pid, '')), coalesce(p_notes, ''), p_source_request, source_kind, p_actor)
    returning id into saved;
    if p_source_request is not null then
      update public.ground_breakers_requests set is_read = true where id = p_source_request;
    end if;
  else
    update public.ground_breakers_customers set name = btrim(p_name), phone = btrim(coalesce(p_phone, '')),
      email = btrim(coalesce(p_email, '')), address = btrim(coalesce(p_address, '')), pid = btrim(coalesce(p_pid, '')),
      notes = coalesce(p_notes, ''), updated_at = now()
      where id = p_id returning id into saved;
    if saved is null then raise exception 'Customer not found' using errcode = 'P0002'; end if;
  end if;
  return saved;
end;
$$;
revoke all on function public.ground_breakers_save_customer(uuid, uuid, uuid, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.ground_breakers_save_customer(uuid, uuid, uuid, text, text, text, text, text, text)
  to service_role;

commit;
