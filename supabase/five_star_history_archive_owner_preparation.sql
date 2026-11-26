-- REVIEW ONLY. Do not apply or enable without the security and deployment review in SUPABASE_SETUP.md.
-- Requires the Five Star owner, admin and company-mapping tables.
begin;

create table public.five_star_history_archive_config (
  singleton boolean primary key default true check (singleton),
  owner_user_id uuid not null,
  company_user_id uuid not null,
  enabled boolean not null default false
);
alter table public.five_star_history_archive_config enable row level security;
revoke all on public.five_star_history_archive_config from public, anon, authenticated, service_role;

create function public.five_star_history_archive_owner()
returns boolean language sql stable security definer set search_path = '' as $$
  select (select auth.uid()) is not null and exists (
    select 1 from public.five_star_history_archive_config c
    join public.bbb_owner_accounts a
      on a.owner_user_id = c.owner_user_id and a.user_id = c.company_user_id
    join public.bbb_owners o on o.user_id = c.owner_user_id
    join public.five_star_admins m on m.user_id = c.company_user_id
    where c.singleton and c.enabled and c.company_user_id = (select auth.uid())
  );
$$;
revoke all on function public.five_star_history_archive_owner() from public, anon, authenticated;
grant execute on function public.five_star_history_archive_owner() to authenticated;

create function public.five_star_lock_history_archive_owner()
returns void language plpgsql security definer set search_path = '' as $$
declare designated public.five_star_history_archive_config%rowtype;
begin
  if (select auth.uid()) is null then
    raise exception 'Designated Five Star archive owner access is required' using errcode = '42501';
  end if;
  select * into designated from public.five_star_history_archive_config
    where singleton and enabled and company_user_id = (select auth.uid()) for share;
  if not found then
    raise exception 'Designated Five Star archive owner access is required' using errcode = '42501';
  end if;
  perform 1 from public.bbb_owner_accounts
    where owner_user_id = designated.owner_user_id and user_id = designated.company_user_id for share;
  if not found then raise exception 'Owner mapping is unavailable' using errcode = '42501'; end if;
  perform 1 from public.bbb_owners where user_id = designated.owner_user_id for share;
  if not found then raise exception 'Owner membership is unavailable' using errcode = '42501'; end if;
  perform 1 from public.five_star_admins where user_id = designated.company_user_id for share;
  if not found then raise exception 'Company management access is unavailable' using errcode = '42501'; end if;
end;
$$;
revoke all on function public.five_star_lock_history_archive_owner() from public, anon, authenticated;

commit;
