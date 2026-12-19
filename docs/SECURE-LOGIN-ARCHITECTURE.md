# Secure Login Architecture & Employee Identity Mapping

**Branch:** `feature/super-app-foundation`  
**Status:** Design proposal only — not deployed  
**Purpose:** Keep the existing Employee ID + PIN sign-in experience while replacing browser-side PIN verification and localStorage identity trust with Supabase Auth and server-enforced authorization.

## 1. Decisions and constraints

- Preserve existing `employees.id` UUIDs, `emp_code`, attendance foreign keys and all attendance history.
- Preserve `employees.role` as the existing job-role value (admin, supervisor, service_engineer, technician, helper, trainee, employee). Do not reuse it as the app access role.
- Add a separate server-controlled identity/access mapping.
- Never select, display, store, transmit back to the client, or log plaintext PINs or PIN hashes.
- Do not put a service-role key in frontend code, mobile bundles, GitHub source or client-accessible environment variables.
- Existing production project is the user's only Supabase project. This document must not be treated as authorization to run SQL, create Auth users, deploy Edge Functions, change RLS, or change Storage policies in production.

## 2. Target identity model

The existing employee row remains the business record. Supabase Auth becomes the login/session authority.

| Entity | Purpose | Key relationship |
|---|---|---|
| `auth.users` | Authenticated session identity | One Auth user maps to one employee |
| `public.employees` | Existing employee/business record | Keep existing `id` and all operational columns |
| `private.employee_auth_map` (proposed) | Protected Auth UUID → employee UUID mapping | `auth_user_id` unique; `employee_id` unique FK to employees.id |
| `private.employee_credentials` (proposed) | PIN verifier and credential lifecycle metadata | One row per employee; no client read |
| `private.employee_access_roles` (proposed) | Server-controlled application access role | Employee can have one or more explicitly granted roles |
| `private.auth_login_attempts` (proposed) | Persistent throttling and lockout counters | Keyed by normalized employee code/account and safe network fingerprint |

All `private.*` objects above are design names. Confirm Supabase schema conventions, grants and Edge Function access before writing migrations. The client must have no direct SELECT/INSERT/UPDATE/DELETE access to credential or login-attempt tables.

## 3. Proposed mapping fields

### employee_auth_map
- `auth_user_id uuid primary key references auth.users(id) on delete restrict`
- `employee_id uuid not null unique references public.employees(id) on delete restrict`
- `created_at timestamptz not null default now()`
- `linked_by uuid null` (trusted admin/service actor, if applicable)
- Optional `link_status` only if a reviewed lifecycle requires it

Enforce one-to-one mapping. Do not accept either UUID from the login request as an authority. The server resolves the employee from the verified Auth identity.

### employee_credentials
- `employee_id uuid primary key references public.employees(id) on delete cascade`
- `pin_hash text not null` (strong password-hashing verifier; never exposed)
- `hash_version text not null` (algorithm/parameter version for future upgrades)
- `must_reset boolean not null default true`
- `changed_at timestamptz not null`
- `failed_attempts integer not null default 0`
- `locked_until timestamptz null`

The final design may put throttle state in a separate table/service to avoid concurrent-update races. Use a memory-hard password hashing algorithm supported by the selected Edge Function runtime (for example Argon2id where the runtime/library is verified). Do not use plain SHA-256 or reversible encryption as PIN storage. Since a short PIN has low entropy, hashing alone is not enough: enforce strong server-side rate limits and preferably require six digits.

### employee_access_roles
- `employee_id uuid not null references public.employees(id) on delete cascade`
- `access_role text not null check (access_role in ('admin','hr','supervisor','employee'))`
- `granted_at timestamptz not null default now()`
- `granted_by uuid null`
- Primary key: (`employee_id`, `access_role`)

Only trusted provisioning/admin functions may grant or revoke access roles. Do not store access roles in user-editable Auth metadata. If claims are later added to JWTs, derive them from trusted server-controlled data and account for token refresh/revocation delay.

## 4. Employee ID + PIN sign-in flow

1. User enters Employee ID and PIN in the existing login screen.
2. Client sends the credentials over HTTPS to a dedicated Edge Function. No direct query to `employees.pin_code`.
3. Function normalizes Employee ID, applies persistent throttling before expensive hash verification, and returns a generic failure for unknown, inactive, locked or incorrect credentials.
4. Function loads the employee's active status and stored PIN verifier from protected tables. It verifies the PIN in constant-time using the selected password-hashing library.
5. On success, the function must establish a genuine Supabase Auth session for the mapped Auth user.
6. Client receives only the normal Auth session response and a minimal profile required by the app: employee UUID, employee code, display name, job role, assigned site and approved access role(s). No PIN, hash, throttle counters or privileged mapping fields.
7. App initializes using the authenticated session and freshly loaded server-backed profile. A local cached profile may be used only for display while loading; it never authorizes a request.
8. Logout clears the Auth session and in-memory profile. Session refresh and revocation follow Supabase Auth behavior.

**Critical unresolved engineering decision:** how the Edge Function securely returns/establishes a Supabase Auth session after custom PIN verification. Candidate designs include a supported one-time token exchange or a carefully validated custom-token approach. Do not assume Admin magic-link generation plus client OTP verification is suitable for this internal Employee ID flow. Validate the exact mechanism end-to-end in an isolated Supabase test project/local stack before implementation. The service-role key must remain only in Edge Function secrets.

## 5. PIN lifecycle

- **First secure enrollment:** require a controlled reset rather than silently trusting/copying the existing plaintext PINs. Verify employee identity through an owner-approved process.
- **Own PIN change:** require valid Auth session, current PIN verification or an approved re-authentication method, new PIN policy and server-side throttling.
- **Admin/HR reset:** trusted function only; HR reset capability must be explicitly delegated. Admin/HR cannot read an existing PIN.
- **Employee deactivation:** block sign-in immediately and revoke/deny sessions through a tested server-side process. RLS must also check active status so a stale JWT alone cannot retain data access.
- **Lost device/session:** revoke sessions using supported Auth admin operations and require fresh sign-in.
- **PIN policy:** prefer six digits; reject common/repeated/sequential PINs where practical. Do not disclose whether Employee ID exists.

## 6. Authorization and profile loading

- Resolve `auth.uid()` through the protected mapping to exactly one `employees.id`.
- Verify `employees.is_active = true` for protected data access.
- Resolve application access roles from protected mapping, not `employees.role`, localStorage, user metadata or client parameters.
- Keep job role and application access role distinct in API responses and UI.
- Employee access is limited to own records.
- Supervisor access is limited to site assignments verified from protected server-side data.
- HR/Admin access is explicit and auditable.
- All privileged mutations (employee provisioning, deactivation, PIN reset, access-role grants, attendance correction, retention cleanup) use trusted server-side operations with audit records.

## 7. Client changes required at cutover

- Remove `select('*, locations(*)')` from login.
- Remove `pin_code` from every client query, employee object, staff list, edit form, profile and export.
- Remove `currentUser.pin_code` comparisons and direct client writes to `employees.pin_code`.
- Replace `localStorage.ks_user` full-row persistence with Supabase Auth session persistence and minimal profile loading.
- Do not let startup call `initApp()` based on a cached role; require a valid Auth session and active employee mapping.
- Ensure all API/DB requests use the authenticated session and are checked by RLS or trusted functions.
- Preserve the existing UI login fields (Employee ID + PIN) and app ID. The UI experience can stay familiar while its backend changes.
- Keep attendance, IST calculations, GPS/geofence, selfies, offline queue, reports and exports unchanged in behavior; adapt only their authorization/data-access path after tests.

## 8. Migration and test sequence

### Before any implementation
- Obtain a separate Supabase test project (preferred) or genuinely isolated local Supabase environment.
- Confirm the Auth session issuance design using disposable test users.
- Confirm the password-hashing library and rate-limit persistence/concurrency behavior.
- Design an owner-approved employee identity verification process for first PIN enrollment.
- Prepare backup/restore and rollback procedures.

### Isolated test acceptance
- Correct PIN for active mapped employee succeeds.
- Wrong PIN, unknown employee code, inactive employee and locked account return indistinguishable generic errors.
- Repeated attempts trigger durable throttling across devices/functions.
- No PIN or hash appears in network responses, logs, localStorage, browser storage, analytics or error reports.
- One Auth user cannot map to multiple employees; one employee cannot be mapped to multiple Auth users.
- Unmapped Auth user and inactive employee are denied.
- Employee cannot change their own access role or read another employee's profile/attendance by changing request parameters.
- Supervisor cannot read or modify another site's records.
- HR cannot grant Admin or change access roles.
- Expired/revoked sessions fail protected operations.
- Offline punches are re-authorized at sync and cannot spoof employee identity.
- Existing attendance history, exports, IST calculations and all current role workflows pass regression tests.

### Production rollout (separate approval required)
1. Back up and verify restore.
2. Schedule a maintenance window and communicate PIN reset/enrollment.
3. Apply additive identity tables and functions only after test acceptance.
4. Migrate/link employees in controlled batches; do not export PINs.
5. Cut over login and session handling.
6. Verify all role and regression tests.
7. Apply RLS table by table only after every query/action is covered.
8. Migrate selfie Storage separately; do not make the current public bucket private until signed URLs and legacy image compatibility pass.
9. Keep a tested rollback path and monitor denials, failed sign-ins and attendance sync.

## 9. Current status

- [x] Existing schema, current login weaknesses, role matrix and call graph reviewed.
- [x] Proposed identity mapping and secure login flow documented.
- [ ] Session issuance mechanism validated in isolated Supabase.
- [ ] PIN hashing and throttling implementation tested.
- [ ] Additive SQL migration reviewed and tested.
- [ ] Edge Functions implemented and tested.
- [ ] Client cutover and regression tests completed.
- [ ] RLS and Storage rollout approved and tested.

**No SQL has been run. No Auth users have been created. No Edge Functions have been deployed. No production login, RLS, Storage policy or attendance data has been changed.**
