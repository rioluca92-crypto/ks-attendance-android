# Authentication & Authorization Migration — Phase 2A

## Decision
Retain the employee-facing Employee ID + 4–6 digit PIN experience while moving identity, sessions and authorization to Supabase Auth.

## Live-schema findings (2026-12-19)
- `employees`: id (uuid), emp_code (text, unique constraint not yet verified), full_name, pin_code (plain text), role (text), assigned_location_id, is_active, created_at.
- `attendance_logs` references employees and locations.
- `locations` and `holidays` are existing operational tables.
- RLS is disabled on employees, attendance_logs, locations and holidays; no policies were returned.
- The app currently queries employees by emp_code + pin_code from the browser.
- The app stores the full employee row in localStorage under `ks_user`.
- The Admin staff list renders PIN values; employee create/edit and own-PIN change write pin_code directly from the client.
- There is no Supabase Auth sign-in flow in the current app code.

## Non-negotiable safety rules
1. Do not enable RLS on existing operational tables until every existing query and mutation has an appropriate tested policy.
2. Do not put the Supabase service-role key in browser, Android, iOS, source control, build variables exposed to Vite, or client storage.
3. Do not store or return plaintext PINs to clients. Never log PINs.
4. A 4–6 digit PIN is low entropy. The server-side login endpoint must apply per-account and per-IP throttling, generic failure messages, progressive delays/lockout, and monitoring. Prefer 6 digits; force a PIN reset on first secure enrollment.
5. Never trust a role supplied by localStorage or a client request. Resolve role and active status from protected server-side data tied to the authenticated user.
6. Keep existing attendance calculations, IST behavior, offline queue semantics and exports unchanged during the authentication cutover.
7. Existing PINs are currently plaintext. Treat them as compromised credentials during migration; do not silently copy them into Auth passwords or expose them in migration output.

## Target design
- Supabase Auth user UUID is the authenticated identity.
- A protected mapping links Auth UUID to the existing employee UUID.
- Employee ID remains the login identifier shown in the app.
- A server-side Supabase Edge Function resolves Employee ID, verifies a securely hashed PIN, applies rate limits, and establishes an Auth session using a short-lived, one-time Auth flow. The service-role key exists only as an Edge Function secret.
- Authenticated app startup obtains a minimal employee profile (id, emp_code, full_name, role, assigned_location_id, is_active and required location data); never fetches pin_code.
- Server-side role checks and RLS enforce access. UI visibility is only a convenience, not authorization.
- PIN reset/change, employee provisioning/deactivation and role changes are privileged server-side operations.
- Keep HR/payroll/bank/identity data in separately protected tables.

## Required staged rollout
### Stage A — inventory and test design
- Inventory every Supabase read/write in `public/app.js`, including admin, supervisor, employee, reports, offline sync and storage access.
- Verify constraints, storage bucket policies, current admin bootstrap and all role values.
- Build a role/action matrix for Admin, HR, Supervisor and Employee.
- Add automated checks for no client PIN selection/rendering and no service-role secret in client bundle.

### Stage B — additive identity foundation
- Add Auth-to-employee mapping and credential/rate-limit metadata without changing existing attendance rows.
- Build and test Edge Functions for enrollment, Employee ID + PIN login, PIN reset and privileged employee provisioning.
- Migrate employees in a controlled batch; force secure PIN reset as required.
- Keep the old login available only in a controlled rollback window; never run two competing authorization paths indefinitely.

### Stage C — client cutover
- Replace plaintext PIN query with Edge Function login and Supabase Auth session handling.
- Replace `ks_user` full-row persistence with Auth session persistence and a minimal in-memory profile.
- Remove PIN from staff list, employee selects, edit forms, profile objects and all logs.
- Update logout, session refresh, PIN change, employee create/edit and role assignment.
- Test online and offline attendance behavior, including queued punches after session expiry.

### Stage D — RLS rollout
- Add least-privilege policies table by table, after query inventory.
- Test with separate Admin, HR, Supervisor and Employee test accounts.
- Verify unauthorized direct API requests fail, not merely hidden UI screens.
- Enable and, where appropriate, force RLS only after all tests pass.
- Review Storage policies for selfies separately.

## Current release status
Planning and code inspection only. No live database, Auth users, PINs, RLS policies or production login behavior have been changed by this document. The existing feature branch remains isolated from main.


## Additional findings from constraint and Storage inspection (2026-12-19)
- `employees.emp_code` has a UNIQUE constraint and `employees.id` is the primary key.
- Existing role CHECK constraint permits: admin, supervisor, service_engineer, technician, helper, trainee, employee. Preserve these job roles; introduce HR permissions separately rather than rewriting job roles.
- Current role counts: admin 1, supervisor 1, helper 2, trainee 1.
- Storage RLS is enabled on `storage.objects`, but the `selfies` bucket is public and has broad public SELECT, INSERT and DELETE policies (some duplicate policies). Public bucket URLs are used by the app.
- App storage usage found: direct upload on online clock-in/out and offline queue sync; public URL generation; admin retention cleanup lists and deletes old objects; attendance history/report views consume stored URLs.
- Do not make `selfies` private or remove policies until signed-URL migration, cleanup authorization and historical-image compatibility are implemented and tested.
- Treat existing selfie URLs as exposed. Do not assume that enabling Storage RLS alone protects objects in a public bucket.

## Authentication and authorization implementation inventory (2026-12-19)

Reviewed the current login/startup, PIN change, offline synchronization, staff rendering/editing, and core Supabase access sites in `public/app.js`.

### Confirmed operations to account for before RLS
- `employees`: login by employee code and plaintext PIN; startup profile refresh; supervisor site roster; admin staff listing; employee lookup for attendance corrections; employee create, edit, and delete; role/site assignment.
- `attendance_logs`: employee self-read and punch insert/update; offline punch lookup/insert/update; supervisor assigned-site read; admin day/range reports; attendance correction, insert, and delete; client-side three-year cleanup; auto-clock-out scan/update.
- `locations`: current site/profile joins; offline geofence coordinate/radius lookup; admin list/create/edit/delete; shift and attendance-rule reads.
- `holidays`: employee/supervisor/admin date-range reads; add/edit/delete operations.
- Storage `selfies`: online and offline upload, public URL generation, history/report image reads, and client-side retention list/delete.
- Local persistence: complete employee row currently stored as `ks_user`; offline punches and cleanup timestamps stored in localStorage.

This is a first-pass source inventory, not yet a complete policy specification. Each query must be mapped to its caller, row scope, required role, and whether it should remain a direct client query or become a trusted server operation.

### Confirmed login/session weaknesses
- Login compares the PIN in a browser-side query.
- `ks_user` restores a complete employee object before server revalidation.
- UI initialization trusts the role in that restored object.
- Profile refresh can re-fetch the full employee row.
- Own-PIN change compares the PIN in browser memory and writes the new PIN directly.
- Staff list displays PIN values; employee create/edit writes PIN values directly.
- Offline sync writes attendance and uploads selfies using the current public client access path.
- Client-side auto-clock-out and retention cleanup perform broad operations that cannot be safely granted to ordinary employee sessions.

### Draft access-role model
See [ROLE-SECURITY-MATRIX.md](./ROLE-SECURITY-MATRIX.md). It keeps existing job-role values in `employees.role` and proposes a separate protected access-role mapping for Admin, HR, Supervisor, and Employee. The matrix is a draft pending business-owner confirmation and test coverage.

### Authentication design constraint
Employee ID + PIN must remain the user-facing sign-in experience, but PIN verification and throttling must be server-side. A successful verification must establish a real Supabase Auth session; returning a trusted profile alone is not authentication. Supabase documents Admin-generated magic links/hashed tokens and client `verifyOtp` exchange, but the exact internal-identity provisioning and one-time-token flow must be validated in a non-production test before implementation. Never return the service-role key or use a client-generated role claim. Trusted access claims must be derived from protected server-side data, not user-editable metadata.

### Current work status
- [x] First-pass login, session, PIN, offline-sync, employee, attendance, location, holiday, and selfie operation inventory.
- [x] Draft access-role matrix added.
- [ ] Complete every query-to-role/row-scope mapping and confirm edge cases.
- [ ] Validate the Auth one-time-session exchange and internal employee identity design in a test environment.
- [ ] Implement additive migration files and Edge Functions only after the design passes review.
- [ ] No live Supabase schema, Auth users, PINs, RLS, Storage policies, or production login behavior changed.

## Single-project constraint and safe testing decision (2026-12-19)

The owner confirmed that the current Supabase project is the only available project. Therefore:
- Do not test Auth user creation, synthetic-email identity provisioning, token exchange, PIN migration, RLS policies, or Storage policy changes against the live project.
- Do not run experimental SQL or deploy experimental Edge Functions to the production project.
- Continue repository-only work: complete the query/permission map, write reviewed additive migrations and Edge Function source, add static/automated checks, and document exact deployment steps.
- Before any live cutover, obtain an isolated environment: preferably a separate Supabase test project; alternatively a genuinely isolated Supabase local development stack or supported preview branch. A separate schema in the same live project is not sufficient isolation for Auth identity and production data.
- If no isolated environment can be arranged, pause before executing the Auth migration or enabling RLS. Keep the current production app and its existing login path running until safe end-to-end validation is possible.
- Any production rollout must be separately approved by the owner after a backup/restore plan, maintenance window, rollback steps, and role-based acceptance tests are ready.

