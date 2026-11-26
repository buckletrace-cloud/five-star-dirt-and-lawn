-- Apply after bbb_load_history_archive.sql and bbb_owner_messages.sql.
begin;

alter table public.bbb_owner_messages add column if not exists archived_at timestamptz;
revoke update on public.bbb_owner_messages from public, anon, authenticated;
grant update (is_read) on public.bbb_owner_messages to authenticated;
drop policy if exists bbb_owner_messages_read on public.bbb_owner_messages;
create policy bbb_owner_messages_read on public.bbb_owner_messages for select to authenticated
  using (public.bbb_load_is_archive_owner() or (archived_at is null and public.bbb_load_is_owner()));
drop policy if exists bbb_owner_messages_update on public.bbb_owner_messages;
create policy bbb_owner_messages_update on public.bbb_owner_messages for update to authenticated
  using (public.bbb_load_is_archive_owner() or (archived_at is null and public.bbb_load_is_owner()))
  with check (public.bbb_load_is_archive_owner() or (archived_at is null and public.bbb_load_is_owner()));

do $migration$
begin
  if to_regclass('public.bbb_contact_messages') is not null then
    alter table public.bbb_contact_messages add column if not exists archived_at timestamptz;
    revoke update on public.bbb_contact_messages from public, anon, authenticated;
    grant update (is_read) on public.bbb_contact_messages to authenticated;
    drop policy if exists bbb_contact_owner_read on public.bbb_contact_messages;
    create policy bbb_contact_owner_read on public.bbb_contact_messages for select to authenticated
      using (public.bbb_load_is_archive_owner() or (archived_at is null and public.bbb_load_is_owner()));
    drop policy if exists bbb_contact_owner_update on public.bbb_contact_messages;
    create policy bbb_contact_owner_update on public.bbb_contact_messages for update to authenticated
      using (public.bbb_load_is_archive_owner() or (archived_at is null and public.bbb_load_is_owner()))
      with check (public.bbb_load_is_archive_owner() or (archived_at is null and public.bbb_load_is_owner()));

    execute $function$
      create or replace function public.bbb_create_customer_from_message(p_message_id uuid)
      returns uuid language plpgsql security definer set search_path = '' as $body$
      declare customer_id uuid; message public.bbb_contact_messages%rowtype;
      begin
        if (select auth.uid()) is null or not public.bbb_load_is_owner() then
          raise exception 'BBB owner access is required' using errcode = '42501';
        end if;
        select * into message from public.bbb_contact_messages
          where id = p_message_id and archived_at is null for update;
        if not found then raise exception 'Contact message not found' using errcode = 'P0002'; end if;
        insert into public.bbb_customers (source_message_id, company_name, name, phone, email)
          values (message.id, message.company_name, message.name, message.phone, message.email)
          returning id into customer_id;
        return customer_id;
      end;
      $body$
    $function$;
    revoke all on function public.bbb_create_customer_from_message(uuid) from public, anon, authenticated;
    grant execute on function public.bbb_create_customer_from_message(uuid) to authenticated;
  end if;
end
$migration$;

create table if not exists public.bbb_message_archive_events (
  id bigint generated always as identity primary key,
  source text not null check (source in ('contact', 'load')),
  message_id uuid not null,
  actor_id uuid not null references auth.users(id),
  archived boolean not null,
  created_at timestamptz not null default now()
);
alter table public.bbb_message_archive_events enable row level security;
revoke all on public.bbb_message_archive_events from public, anon, authenticated;
grant select on public.bbb_message_archive_events to authenticated;
drop policy if exists bbb_message_archive_owner_read on public.bbb_message_archive_events;
create policy bbb_message_archive_owner_read on public.bbb_message_archive_events
  for select to authenticated using (public.bbb_load_is_archive_owner());

create or replace function public.bbb_set_message_archived(p_source text, p_id uuid, p_archived boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare changed integer;
begin
  if (select auth.uid()) is null or not public.bbb_load_is_archive_owner() then
    raise exception 'Designated BBB owner access is required' using errcode = '42501';
  end if;
  if p_id is null or p_archived is null or p_source is null or p_source not in ('contact', 'load') then
    raise exception 'A message and archive action are required' using errcode = '22023';
  end if;
  if p_source = 'contact' then
    update public.bbb_contact_messages set archived_at = case when p_archived then now() else null end
      where id = p_id and (archived_at is not null) is distinct from p_archived;
  else
    update public.bbb_owner_messages set archived_at = case when p_archived then now() else null end
      where id = p_id and (archived_at is not null) is distinct from p_archived;
  end if;
  get diagnostics changed = row_count;
  if changed <> 1 then raise exception 'Message not found or archive status already changed' using errcode = 'P0002'; end if;
  insert into public.bbb_message_archive_events(source, message_id, actor_id, archived)
    values (p_source, p_id, (select auth.uid()), p_archived);
end;
$$;
revoke all on function public.bbb_set_message_archived(text, uuid, boolean) from public, anon, authenticated;
grant execute on function public.bbb_set_message_archived(text, uuid, boolean) to authenticated;

commit;
