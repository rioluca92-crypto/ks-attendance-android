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
