# Data Access & Authorization Inventory

Branch: `feature/super-app-foundation`  
Source reviewed: `public/app.js` (4,532 lines at review time)  
Purpose: prepare the existing Attendance app for Supabase Auth and enforceable RLS without changing attendance rules or records.

> This is a first-pass operation inventory, not a production-ready RLS policy set. Query filters in browser code are not security boundaries. Final policies must be tested against authenticated identities and direct API requests.

## 1. Current architecture and immediate risks

- The browser creates the Supabase client using the public publishable/anon key. This key is expected to be public; it must be protected by RLS and server-side authorization.
- Login queries `employees` using employee code + plaintext `pin_code` and `is_active`; it stores the returned employee row in localStorage as `ks_user`.
- Startup restores `ks_user` from localStorage and trusts its role for UI routing.
- PIN change and employee create/edit operations write plaintext PINs from the browser.
- Staff listing/edit paths select employee rows containing PIN data; the staff list displays PIN values.
- Client-side cleanup directly deletes old attendance rows and lists/deletes old selfie objects.
- Existing tables have RLS disabled (per owner-provided schema inspection). The `selfies` bucket is public and has public read/upload/delete policies (per owner-provided Storage inspection).
- Do not enable RLS or change the selfie bucket/policies until the migration and compatibility tests are complete.

## 2. Table operation inventory

| Area / operation | Current caller / code area | Required authorization after migration | Target access pattern |
|---|---|---|---|
| Employee login by code + PIN | `login()`, approx. lines 683–725 | Active employee only; server verifies PIN and applies persistent throttling | Trusted Edge Function; return short-lived Auth session, never employee PIN |
| Restore employee profile | startup / `initApp()`, approx. lines 783–850 | Authenticated user mapped to active employee; own profile only | Auth session + protected profile query/RPC |
| Change own PIN | `changeOwnPin()`, approx. lines 733–777 | Employee may change own credential after verification | Trusted server function; hash and rate-limit |
| Employee self attendance | `loadEmployeeDashboard()`, `handlePunch()`, history functions | Employee reads own attendance and holidays needed for own calculations; punch only for self | RLS for own rows; punch validation must be server-enforced |
| Offline punch synchronization | `syncOfflineQueue()`, approx. lines 530–630 | Re-authorize current employee, active status, site assignment and punch rules at sync time | Trusted punch endpoint/RPC; reject or quarantine expired/revoked sessions |
| Auto clock-out scan/update | `runAutoClockOutCheck()`, approx. lines 633–680 | Trusted scheduled/system process only | Server scheduled function; never general employee client authority |
| Supervisor assigned-site roster | `loadSupervisorDashboard()`, approx. lines 1892–1990 | Supervisor only; assigned sites and active crew at those sites | RLS based on protected site assignment |
| Supervisor assigned-site attendance | supervisor dashboard/history, approx. lines 1900–1998 and 2219–2255 | Assigned-site records only; own records remain visible | RLS; do not trust client-supplied site ID |
| Supervisor site holidays read/write | `loadSupervisorSiteHolidays()`, `addSupervisorSiteHoliday()`, `deleteSupervisorSiteHoliday()`, approx. lines 1998–2085 | Supervisor limited to assigned site; writes audited | RLS plus constrained RPC for writes |
| Supervisor manual attendance | `submitManualAttendance()`, approx. lines 2088–2180 | Explicit permission for assigned site; reason and audit trail mandatory | Trusted RPC/Edge Function |
| Attendance correction / force clock-out / delete | Admin attendance functions, approx. lines 2907–3265 | Admin or specifically delegated attendance-correction permission; audit every change | Trusted RPC/Edge Function; no unrestricted direct update/delete |
| Admin attendance and report reads | `loadAdminLogsForDate()`, `loadAdminDashboard()`, report builders, approx. lines 2907–2930, 3269–3400, 3796–3810, 4420–4435 | Admin; HR only for explicitly approved HR reports; minimize employee fields | RLS for authorized reads; views/RPCs for report projections |
| Employee provisioning/edit/deactivation/delete | `addEmployee()`, `editEmployee()`, `saveEditedEmployee()`, `deleteEmployee()`, approx. lines 3442–3465, 3587–3683 | Admin; limited HR provisioning only if delegated; role changes restricted to Admin | Trusted server operations; preserve job-role values separately from access roles |
| Location/site CRUD | `addLocation()`, `editLocation()`, `saveEditedLocation()`, `deleteLocation()`, approx. lines 3404–3440, 3477–3585 | Admin only; site assignment changes privileged | Trusted server operations; supervisor/employee read only sites required for work |
| Holiday administration | `addHoliday()`, `editHoliday()`, `deleteHoliday()`, approx. lines 3465–3476, 3685–3745 | Admin; supervisor limited to assigned site if allowed | RLS plus constrained write operations |
| Attendance retention cleanup | `autoCleanOldAttendanceLogs()`, approx. lines 150–190 | System retention process only | Server scheduled function with retention audit; remove client delete |
| HR master export | `exportHRMasterWorkbook()`, approx. lines 4418–4435 | Admin / explicitly permitted HR | Authorized server-backed dataset; no broad employee fields by default |

## 3. Storage operation inventory: `selfies`

| Operation | Current behavior | Required target |
|---|---|---|
| Clock-in selfie upload | Browser uploads to public `selfies` bucket and obtains public URL | Authenticated upload constrained to employee + attendance record; private object path |
| Clock-out selfie upload | Same public upload flow | Same constraints |
| Offline selfie upload | Queue sync uploads after connectivity returns | Re-check Auth session, employee status and attendance authorization at sync |
| History/report image display | Uses saved public URLs | Migrate to private object keys and short-lived signed URLs; preserve historical compatibility during transition |
| Retention list/delete | Browser lists bucket and deletes expired files | Server-only scheduled cleanup with audit |

Do not remove public access or change old URL behavior until signed URL support, old-record compatibility, upload limits, path ownership and cleanup are tested. Existing public selfie URLs should be treated as exposed.

## 4. Authorization roles (separate from job title)

Keep `employees.role` as the existing job-role field (`admin`, `supervisor`, `service_engineer`, `technician`, `helper`, `trainee`, `employee`). Do not overwrite these values to represent application access.

Use a separate protected access-role/permission mapping:
- **Admin:** all approved administrative operations and access-role assignment.
- **HR:** employee master and approved HR reports; limited provisioning/PIN reset only when delegated; cannot grant Admin or change access roles.
- **Supervisor:** assigned-site attendance and crew visibility; narrowly scoped site actions; no global access.
- **Employee:** own profile, own attendance, own clock-in/out and own credential change.

An authenticated employee identity must map to the existing employee UUID. Active status and permissions must be read from trusted server-controlled data, never from localStorage, editable user metadata, or request parameters. Unmapped/inactive users are denied.

## 5. Required migration and rollout gates

1. Build and test the Employee ID + PIN verification endpoint in a non-production Supabase project. Do not assume a synthetic email/magic-link exchange works until verified end-to-end.
2. Store only a secure salted PIN verifier server-side; use a suitable password-hashing scheme supported by the chosen Edge Function runtime. Never log PINs or return PIN hashes.
3. Enforce persistent per-account throttling, progressive delays/lockout, generic failure responses and monitoring. Prefer six-digit PINs and require reset/enrollment during migration because existing PINs are plaintext and low entropy.
4. Establish Supabase Auth session and trusted mapping to existing employee UUID. Keep service-role credentials only in Edge Function secrets.
5. Remove full employee row/PIN from localStorage; restore profile from authenticated server-backed data.
6. Implement RLS and trusted operations only after every current query is mapped and tested. Avoid breaking the offline punch queue; server must re-authorize every queued event at sync.
7. Migrate selfie access with signed URLs and historical compatibility before making the bucket private.
8. Test Admin, HR, Supervisor, Employee, inactive/unmapped users, direct REST/API calls, cross-employee reads, cross-site reads, attendance corrections, PIN reset, session expiry, offline sync and rollback.
9. Keep the existing production login and current RLS/Storage configuration unchanged until the replacement passes the complete test plan.

## 6. Non-regression requirements

- Preserve existing attendance calculations, IST timezone, geofence rules, selfie capture, offline queue semantics, PDF/Excel exports, site shifts, holidays and auto clock-out behavior.
- Preserve existing employee UUIDs and all attendance history.
- Do not change Android application ID, signing configuration or release credentials.
- Do not merge or release an APK without explicit owner approval.
