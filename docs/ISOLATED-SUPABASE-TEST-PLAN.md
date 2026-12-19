# Isolated Supabase Auth Foundation Test Plan

**Status: preparation only — not approved for production.**

This plan is for a disposable local Supabase stack or a separate Supabase test project. The only currently known project is the live KS Electro Solutions project, so do not apply the draft migration there.

## 1. Isolation gate

Use one of these environments, in preference order:

1. A new, separate Supabase test project with no production data.
2. A local Supabase stack started with the Supabase CLI and Docker.

Do not use a second schema in the live project as a substitute. Auth identities, database roles, Edge Functions and Storage are project-wide concerns.

Before proceeding, confirm:
- [ ] The project URL is visibly different from the production URL, or the local CLI reports a local API URL.
- [ ] No production database dump, employee PIN, selfie, access token or service-role key has been copied into the test environment.
- [ ] Test employee records use invented names, employee codes and random UUIDs.
- [ ] The test environment can be discarded without affecting live operations.

## 2. Local environment setup (Android/Termux is not the recommended host)

The Supabase local stack requires Docker. If Docker is not available on the computer, use a separate Supabase test project instead.

On a computer with Docker and the Supabase CLI installed:

```sh
supabase init
supabase start
supabase status
```

Confirm that the displayed API URL is local before applying any migration. Keep all local credentials in the local environment; never commit them.

Copy the reviewed draft into the local project's migration folder only after confirming the environment is local:

```sh
mkdir -p supabase/migrations
cp docs-or-reviewed-copy/20261219000000_auth_identity_foundation.sql supabase/migrations/
supabase db reset
```

The repository's draft is currently stored under `supabase/migrations/`, but it is intentionally not run by CI or any deployment workflow. Do not run `supabase db push` while linked to the production project.

## 3. Validate schema objects

After applying the migration in the isolated environment, run the read-only checks in `supabase/tests/identity-foundation-smoke.sql`.

Expected:
- Four tables exist in the `private` schema.
- RLS is enabled on all four.
- No policies grant access to `anon` or `authenticated`.
- No table-level privileges are granted to `anon` or `authenticated`.
- `service_role` has the schema/table access required by the draft.
- Existing public operational tables remain present and unchanged.

A successful smoke test confirms only the database structure and privilege baseline. It does not validate Edge Function authentication, login throttling behavior, Auth session issuance, or production readiness.

## 4. Required engineering tests before any live migration

- [ ] Validate the exact supported Auth session issuance flow for Employee ID + PIN in the isolated project.
- [ ] Verify PIN hashing with a modern password-hashing algorithm and server-side verification.
- [ ] Verify generic login errors and persistent throttling across Edge Function restarts.
- [ ] Verify inactive employees and employees without an explicit access-role mapping are denied.
- [ ] Verify a user cannot select another employee's identity or role by changing client payloads.
- [ ] Verify a normal employee cannot read another employee's attendance or profile.
- [ ] Verify supervisor access is limited to assigned sites.
- [ ] Verify admin/HR boundaries and audit events.
- [ ] Verify session expiry, revocation, offline punch reauthorization and PIN reset.
- [ ] Verify no PIN, hash, service-role key or sensitive token is written to browser storage or logs.
- [ ] Run attendance regression tests before enabling any RLS on existing operational tables.

## 5. Explicitly out of scope

This draft does not:
- Create Auth users or synthetic email identities.
- Define the Employee ID + PIN Edge Function or issue an Auth session.
- Change the existing `employees.role` job-role values.
- Change any existing public table, attendance calculation or query.
- Change selfie bucket visibility, URLs or Storage policies.
- Add RLS policies to existing operational tables.
- Authorize a production rollout.

## 6. Stop conditions

Stop and review if:
- The CLI is linked to the live project.
- Any command proposes changing existing public tables or Storage policies.
- The SQL test output differs from the expected results.
- The Auth session issuance method is not demonstrated end-to-end in isolation.
- Existing attendance regression tests fail.

**Production gate:** a separate test environment, successful isolated tests, reviewed migration and explicit owner approval are all required before any production change.
