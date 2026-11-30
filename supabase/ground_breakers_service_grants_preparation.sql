-- Explicit service-role table grants for the Ground Breakers server and owner-access function.
-- Needed because this project's default privileges on new public tables grant the API roles
-- only TRUNCATE/REFERENCES/TRIGGER/MAINTAIN, so service_role cannot read or write the tables
-- the drafts assume it can. Apply after the staff/materials, login, crew and BBB-owner-access drafts.
-- Least privilege: only the direct table operations the code performs. All other writes go
-- through security-definer functions whose EXECUTE grants are already set by their drafts.
begin;

-- server/ground-breakers-staff.mjs: crew list login names, crew login provisioning and rollback.
grant select on public.ground_breakers_crew to service_role;
grant select, insert, delete on public.ground_breakers_login_names to service_role;

-- staff provisioning plus supabase/functions/ground-breakers-owner-access: membership create/lookup/rollback.
grant select, insert, delete on public.ground_breakers_staff_access to service_role;

-- supabase/functions/ground-breakers-owner-access: BBB owner mapping and audit log.
grant select, insert, delete on public.ground_breakers_bbb_owner_accounts to service_role;
grant insert on public.ground_breakers_bbb_owner_access_log to service_role;

commit;
