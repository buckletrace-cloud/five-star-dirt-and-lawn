-- Preparation only. Apply after bbb_load_workflow.sql, together with the
-- matching bbb-load-accounts function deployment, after security review.
begin;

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

commit;
