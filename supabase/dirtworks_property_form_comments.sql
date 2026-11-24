-- Run only in the Dirtworks project, after dirtworks_properties.sql.
begin;

create or replace function public.dirtworks_save_property_with_comment(
  p_id uuid, p_pid text, p_name text, p_owner text, p_phone text, p_email text,
  p_address text, p_status text, p_comment text
) returns uuid language plpgsql set search_path = '' as $$
declare v_id uuid;
begin
  v_id := public.dirtworks_save_property(p_id, p_pid, p_name, p_owner, p_phone, p_email, p_address, p_status);
  if p_comment is not null and length(regexp_replace(p_comment, E'^\\s+|\\s+$', '', 'g')) > 0 then
    perform public.dirtworks_add_property_comment(v_id, p_comment);
  end if;
  return v_id;
end;
$$;
revoke all on function public.dirtworks_save_property_with_comment(uuid, text, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.dirtworks_save_property_with_comment(uuid, text, text, text, text, text, text, text, text) to authenticated;

commit;
