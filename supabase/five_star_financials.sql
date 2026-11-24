-- Apply to the Five Star project after five_star_crew_auth.sql and five_star_lawn_care.sql.
begin;

create or replace function public.five_star_financial_rows()
returns table (
  work_id uuid,
  property_id uuid,
  owner_name text,
  address text,
  scheduled_date date,
  payment_status text,
  amount_due numeric
)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not (exists (select 1 from public.five_star_admins where user_id = (select auth.uid()))
          or 'Financials' = any(public.five_star_my_sections())) then
    raise exception 'Financials access required';
  end if;
  return query
    select w.id, p.id, p.owner_name, p.address, w.scheduled_date, w.payment_status, w.amount_due
    from public.five_star_lawn_work w
    join public.five_star_lawn_properties p on p.id = w.property_id;
end;
$$;
revoke all on function public.five_star_financial_rows() from public, anon, authenticated;
grant execute on function public.five_star_financial_rows() to authenticated;

commit;
