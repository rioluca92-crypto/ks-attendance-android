-- Read-only smoke checks for the draft identity schema.
-- Run ONLY after applying the draft migration in an isolated Supabase environment.
-- This script does not modify data or privileges.

do $$
declare
  required_table text;
  required_tables text[] := array[
    'employee_auth_map',
    'employee_credentials',
    'employee_access_roles',
    'auth_login_rate_limits'
  ];
  rls_enabled boolean;
  unexpected_count integer;
begin
  foreach required_table in array required_tables loop
    if to_regclass('private.' || required_table) is null then
      raise exception 'Missing required table private.%', required_table;
    end if;

    select c.relrowsecurity
      into rls_enabled
      from pg_class c
      join pg_namespace n on n.oid = c.relnamespace
     where n.nspname = 'private'
       and c.relname = required_table;

    if rls_enabled is distinct from true then
      raise exception 'RLS is not enabled on private.%', required_table;
    end if;
  end loop;

  select count(*)
    into unexpected_count
    from pg_policies
   where schemaname = 'private'
     and roles && array['anon', 'authenticated']::name[];

  if unexpected_count <> 0 then
    raise exception 'Unexpected anon/authenticated RLS policies found in private schema';
  end if;

  select count(*)
    into unexpected_count
    from information_schema.role_table_grants
   where table_schema = 'private'
     and grantee in ('PUBLIC', 'anon', 'authenticated')
     and privilege_type in ('SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER');

  if unexpected_count <> 0 then
    raise exception 'Unexpected client/public table grants found in private schema';
  end if;

  if to_regclass('public.employees') is null
     or to_regclass('public.attendance_logs') is null
     or to_regclass('public.locations') is null
     or to_regclass('public.holidays') is null then
    raise exception 'An existing operational table is missing';
  end if;

  raise notice 'PASS: identity tables, RLS, client grants and operational table presence checks passed.';
end
$$;

-- Informational privilege check: service_role should be able to use private schema.
select
  has_schema_privilege('service_role', 'private', 'USAGE') as service_role_schema_usage,
  has_table_privilege('service_role', 'private.employee_auth_map', 'SELECT') as service_role_can_select_mapping,
  has_table_privilege('service_role', 'private.employee_credentials', 'SELECT') as service_role_can_select_credentials;
