-- Apply to the Five Star project after the Admin, lawn-care, crew-auth and work-order scripts.
begin;

create table if not exists public.five_star_invoices (
  id uuid primary key default gen_random_uuid(),
  work_id uuid not null unique references public.five_star_lawn_work(id),
  invoice_number integer generated always as identity (start with 1 minvalue 1 maxvalue 9999 no cycle) unique,
  created_at timestamptz not null default now()
);

alter table public.five_star_invoices enable row level security;
revoke all on public.five_star_invoices from public, anon, authenticated;
grant select on public.five_star_invoices to authenticated;

drop policy if exists five_star_invoices_staff_read on public.five_star_invoices;
create policy five_star_invoices_staff_read on public.five_star_invoices
  for select to authenticated using (
    exists (select 1 from public.five_star_admins where user_id = (select auth.uid()))
    or 'Lawn-Care' = any(public.five_star_my_sections())
  );

create or replace function public.five_star_assign_invoice()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  insert into public.five_star_invoices (work_id) values (new.id);
  return new;
end;
$$;
revoke all on function public.five_star_assign_invoice() from public, anon, authenticated;

lock table public.five_star_lawn_work in share row exclusive mode;
drop trigger if exists five_star_assign_invoice on public.five_star_lawn_work;
create trigger five_star_assign_invoice after insert on public.five_star_lawn_work
  for each row execute function public.five_star_assign_invoice();

insert into public.five_star_invoices (work_id)
select work.id from public.five_star_lawn_work work
where not exists (select 1 from public.five_star_invoices invoice where invoice.work_id = work.id)
order by work.created_at, work.id;

create or replace function public.five_star_find_invoice(p_invoice_number integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'invoice_number', invoice.invoice_number,
    'customer_name', property.owner_name,
    'description', work.description,
    'scheduled_date', work.scheduled_date,
    'amount_due', work.amount_due,
    'payment_status', work.payment_status
  )
  from public.five_star_invoices invoice
  join public.five_star_lawn_work work on work.id = invoice.work_id
  join public.five_star_lawn_properties property on property.id = work.property_id
  join auth.users customer on customer.id = (select auth.uid())
  where invoice.invoice_number = p_invoice_number
    and p_invoice_number between 1 and 9999
    and customer.email_confirmed_at is not null
    and length(btrim(property.email)) > 0
    and lower(btrim(property.email)) = lower(btrim(customer.email));
$$;
revoke all on function public.five_star_find_invoice(integer) from public, anon, authenticated;
grant execute on function public.five_star_find_invoice(integer) to authenticated;

commit;
