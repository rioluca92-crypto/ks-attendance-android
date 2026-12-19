-- =============================================================================
-- DESIGN-ONLY MIGRATION: secure employee identity foundation
-- File: 20261219000000_auth_identity_foundation.sql
--
-- SAFETY:
--   * DO NOT execute against the live/only Supabase project.
--   * This file is prepared for review and isolated-environment testing only.
--   * It is additive: it does not alter employees, attendance_logs, locations,
--     holidays, Auth users, existing PIN values, or Storage policies.
--   * No Auth users are created and no PINs are copied or migrated here.
--   * Before use, review grants, schema exposure, Supabase role availability,
--     FK behavior, backup/restore and Edge Function access in a test project.
-- =============================================================================

begin;

create schema if not exists private;

comment on schema private is
  'Non-client identity and credential data. Keep this schema out of PostgREST exposed schemas.';

revoke all on schema private from public, anon, authenticated;

-- Supabase Auth identity -> existing employee UUID. One-to-one mapping.
create table if not exists private.employee_auth_map (
  auth_user_id uuid primary key references auth.users(id) on delete restrict,
  employee_id uuid not null unique references public.employees(id) on delete restrict,
  created_at timestamptz not null default now(),
  linked_by uuid null references auth.users(id) on delete set null
);

comment on table private.employee_auth_map is
  'Trusted one-to-one mapping from Supabase Auth identity to existing employee record. Never accept mapping IDs from clients.';

-- PIN verifier only. No plaintext PIN is stored by this migration.
create table if not exists private.employee_credentials (
  employee_id uuid primary key references public.employees(id) on delete cascade,
  pin_hash text not null,
  hash_version text not null,
  must_reset boolean not null default true,
  changed_at timestamptz not null default now(),
  locked_until timestamptz null,
  created_at timestamptz not null default now(),
  constraint employee_credentials_hash_nonempty check (length(pin_hash) > 20),
  constraint employee_credentials_version_nonempty check (length(hash_version) > 0)
);

comment on table private.employee_credentials is
  'Server-only PIN verifier metadata. Never expose pin_hash or query it from browser/mobile clients.';

-- Access roles are distinct from public.employees.role (the existing job role).
create table if not exists private.employee_access_roles (
  employee_id uuid not null references public.employees(id) on delete cascade,
  access_role text not null,
  granted_at timestamptz not null default now(),
  granted_by uuid null references auth.users(id) on delete set null,
  primary key (employee_id, access_role),
  constraint employee_access_roles_allowed check (
    access_role in ('admin', 'hr', 'supervisor', 'employee')
  )
);

comment on table private.employee_access_roles is
  'Server-controlled application authorization roles. Do not infer from employees.role or client metadata.';

-- Durable throttling buckets. bucket_key must be a server-generated keyed digest;
-- never store raw Employee IDs, PINs or IP addresses here.
create table if not exists private.auth_login_rate_limits (
  bucket_key text primary key,
  failed_attempts integer not null default 0,
  window_started_at timestamptz not null default now(),
  locked_until timestamptz null,
  updated_at timestamptz not null default now(),
  constraint auth_login_rate_limits_key_nonempty check (length(bucket_key) >= 32),
  constraint auth_login_rate_limits_attempts_nonnegative check (failed_attempts >= 0)
);

comment on table private.auth_login_rate_limits is
  'Server-only login throttling state. bucket_key is a keyed digest, not raw account/network data.';

create index if not exists employee_auth_map_employee_id_idx
  on private.employee_auth_map(employee_id);

create index if not exists employee_access_roles_role_idx
  on private.employee_access_roles(access_role, employee_id);

create index if not exists auth_login_rate_limits_locked_until_idx
  on private.auth_login_rate_limits(locked_until)
  where locked_until is not null;

-- Defence in depth: no RLS policies are created here. Access is intended only
-- through reviewed server-side operations after isolated-environment testing.
alter table private.employee_auth_map enable row level security;
alter table private.employee_credentials enable row level security;
alter table private.employee_access_roles enable row level security;
alter table private.auth_login_rate_limits enable row level security;

revoke all on all tables in schema private from public, anon, authenticated;
revoke all on all sequences in schema private from public, anon, authenticated;

-- Edge Functions using the service role may access these tables server-side.
-- Keep the service-role key exclusively in Edge Function secrets.
grant usage on schema private to service_role;
grant select, insert, update, delete on all tables in schema private to service_role;

alter default privileges in schema private
  revoke all on tables from public, anon, authenticated;

commit;
