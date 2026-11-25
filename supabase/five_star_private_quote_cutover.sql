-- REVIEW ONLY: incompatible with the current live form. Do not apply until the
-- protected submission route, trusted gateway and new client are verified.
begin;
revoke insert on public.five_star_customer_requests from public, anon, authenticated;
revoke insert (kind, name, phone, email, address, body, photos)
  on public.five_star_customer_requests from public, anon, authenticated;
drop policy if exists five_star_requests_submit on public.five_star_customer_requests;
commit;
