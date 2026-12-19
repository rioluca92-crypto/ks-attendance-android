# Query-to-Permission Map — Phase 2A

Status: detailed first-pass mapping from the current `public/app.js` source. This is a design artifact only. It does not authorize any production SQL or policy deployment.

**Production safety:** The owner has only one Supabase project. Do not test Auth identity creation, PIN exchange, migrations, RLS, or Storage changes against it. Continue repository-only preparation until an isolated Supabase environment is available.

## Authorization identity model

- Auth identity: Supabase Auth `auth.uid()`.
- Employee identity: protected mapping from Auth UUID to the existing `employees.id` UUID.
- Job title: preserve existing `employees.role` values.
- Access role: separate protected role/permission mapping: Admin, HR, Supervisor, Employee.
- Site scope: derive from protected employee/site assignment records, never from an untrusted client parameter.
- All server functions must verify Auth session, active employee status, permission and row scope on every request.

## Operation map

| Source area (approx. lines) | Table / resource | Existing operation | Intended access and row scope | Recommended enforcement |
|---|---|---|---|---|
| 176–196 | Storage `selfies` | List bucket objects and delete files older than 180 days | System retention job only; Admin may request an audited retention action but must not receive broad bucket delete rights | Scheduled server function; private bucket migration only after signed-URL compatibility |
| 220–235 | `attendance_logs` | Delete records older than three years | System retention job only; never an ordinary logged-in client operation | Scheduled server function with retention policy, audit and backup |
| 545–550 | `locations` | Read latitude, longitude, radius for an offline queued punch | Authenticated active employee; only the site relevant to the employee's queued punch | RLS read for assigned/authorized site; punch endpoint independently validates site and geofence |
| 556–561 | Storage `selfies` | Upload offline punch image and obtain public URL | Authenticated employee; object must be associated with own punch and employee identity | Authenticated upload endpoint/private path; no public write |
| 565–630 | `attendance_logs` | Check duplicate punch; insert clock-in or update clock-out from offline queue | Employee may submit only their own queued punch; validate active status, date, site, duplicate, geofence, time window and idempotency on sync | Trusted punch-sync RPC/Edge Function; re-authorize at sync, reject revoked sessions, use idempotency key |
| 637–680 | `attendance_logs`, joined `locations` | Scan all open logs and auto clock out | System only; no employee/supervisor client may scan all open attendance | Scheduled server function; preserve existing IST and site auto-out calculation |
| 697–713 | `employees` | Login query by employee code + plaintext PIN + active flag | Public client must not read employee table to verify credentials | Edge Function verifies PIN hash with persistent throttling; returns real Auth session |
| 718–728, 783–790 | Browser local storage | Store/restore full employee row as `ks_user` | No employee row or PIN in local storage; only supported Auth session persistence and minimal in-memory profile | Supabase Auth session; profile fetched after server validation |
| 762–770 | `employees` | Verify current PIN in browser and update plaintext PIN | Own credential only; no client-side hash/PIN comparison or direct table update | Trusted PIN-change endpoint; verify old PIN, hash new PIN, throttle, audit |
| 823–834 | `employees`, joined `locations` | Startup re-fetch full employee row by client-supplied ID | Authenticated user may fetch own minimal profile only | Protected profile RPC/view with employee ID derived from Auth mapping; exclude `pin_code` |
| 1565, 1639–1640, 1744 | `holidays` | Read holiday by date or date range | Employee sees only global holidays and holidays for their assigned site; supervisor sees assigned site scope; Admin/HR according to report permission | RLS policy using protected site assignment; avoid broad date-only access |
| 1566–1568, 1639, 1745 | `attendance_logs` | Read own daily, monthly and last clock-out history | Employee only own `employee_id`; supervisor assigned-site scope; Admin/HR authorized report scope | RLS SELECT policy; profile identity must come from Auth mapping |
| 1766–1771, 1804–1809 | Storage `selfies` | Upload clock-in/out image and create public URL | Employee own punch only; private storage object ownership and size/type constraints | Authenticated upload with path ownership; signed read URLs |
| 1774–1827 | `attendance_logs` | Insert clock-in; update clock-out | Employee own row only, but client must not be able to set arbitrary employee ID, status, minutes, site or timestamps | Trusted punch endpoint validates geofence, server time, shift rules, duplicate state and calculation |
| 1909–1965 | `attendance_logs`, `employees` | Supervisor dashboard: assigned-site attendance and active crew | Supervisor only, assigned site(s); employee fields minimized; no other site/global data | RLS via protected supervisor-site mapping |
| 2008–2085 | `holidays` | Supervisor read, insert and delete site holidays | Supervisor only, assigned site; writes should be auditable and limited to permitted site | RLS plus constrained server write function; prevent changing global/other-site holidays |
| 2112–2202 | `attendance_logs` | Supervisor manual attendance / related lookup and update | Explicit delegated permission, assigned site and reason; no global employee selection | Trusted server function; immutable audit event with actor, target, before/after and reason |
| 2243–2249, 2297–2310, 2757–2763 | `attendance_logs`, `holidays` | Supervisor/employee history and range rows | Own employee rows for Employee; assigned site rows for Supervisor | RLS SELECT; holiday scope constrained to global + permitted site |
| 2916–2930 | `attendance_logs` | Admin daily log list with employee/location details | Admin; HR only with approved report permission; no Supervisor/Employee global read | RLS SELECT or restricted reporting RPC |
| 2964–2965 | `attendance_logs`, `employees` | Check existing employee/date record and retrieve assigned site/half-day rule before manual entry | Admin/authorized attendance editor; HR only if delegated; scope to authorized employee/site | Trusted attendance correction endpoint; never trust employee/date/site from client |
| 3032–3078 | `attendance_logs` | Update existing attendance or insert manual attendance | Admin or explicit attendance-correction permission; Supervisor only if narrowly delegated to assigned site; reason required | Trusted RPC/Edge Function and audit trail |
| 3109–3256 | `attendance_logs` | Read/delete/force clock-out/edit attendance record | Admin or explicit correction permission; target record must be in authorized scope | Trusted mutation functions; no broad client DELETE/UPDATE |
| 3287 | `employees` | Admin dashboard employee list, currently selects all fields and joined location | Admin; HR with limited field projection; no PIN or credential metadata to client | Restricted view/RPC; remove `select('*')` and never return `pin_code` |
| 3288–3291 | `attendance_logs`, joined `employees`, `locations` | Admin current/selected-day attendance | Admin; HR with approved report permission | RLS/report view with minimal employee and site fields |
| 3292–3293 | `locations`, `holidays` | Admin site and holiday lists | Admin; HR may read limited site/holiday metadata if needed; supervisor assigned sites only | RLS read scope |
| 3431–3436, 3478, 3556–3582 | `locations` | Create/read/update/delete site and geofence/shift configuration | Admin only | Trusted admin endpoint; validate coordinates, radius and shift values; audit |
| 3450, 3588–3660, 3680 | `employees` | Create employee, read full employee row, update profile/role/PIN/site, delete employee | Admin; HR only narrowly delegated employee-master fields and provisioning; access-role assignment Admin only | Trusted provisioning/edit/deactivation endpoint; no PIN reads; prefer deactivation over destructive delete |
| 3471, 3686–3743 | `holidays` | Admin add/edit/read/delete holidays | Admin; HR if explicitly allowed; Supervisor only assigned-site holiday operations | RLS plus validated server writes and audit |
| 3798–3806 | `employees`, `attendance_logs`, `holidays`, `locations` | Range report joins all staff, attendance, holiday and site rules | Admin; HR only approved HR/report dataset; no Supervisor/Employee global export | Dedicated report RPC/view with permission and date-range limits |
| 4427–4428 | `attendance_logs`, `holidays` | HR master workbook queries | Current UI checks Admin only; keep Admin-only unless HR export permission is explicitly approved | Server-backed report dataset; export must not expose PINs or future confidential fields without permission |

## Critical policy details

### Employee and Auth mapping
- Employee SELECT must return no credential fields.
- Employee self-scope uses the protected Auth-to-employee mapping, not `employee_id` supplied by browser.
- Prevent users from changing `is_active`, `role`, `assigned_location_id`, employee code, or access-role mapping through self-service profile updates.
- Preserve existing job-role CHECK values. Add access roles separately.

### Attendance
- A simple RLS policy on `employee_id = mapped employee id` is not enough for punch writes: the client currently supplies time, site, status, GPS, total minutes and selfie URL.
- Clock-in/out and offline sync should validate on the server and be idempotent.
- Attendance correction/delete is privileged and audited; ordinary employees must never be able to update arbitrary attendance columns.
- Auto clock-out and three-year retention cleanup must leave the browser entirely.
- Preserve offline queue locally, but every queued item must be revalidated when uploaded.

### Holidays and locations
- Date-only holiday queries currently return rows across all sites. Policies must limit results to global holidays and the caller's authorized site(s).
- Site GPS/shift configuration is sensitive operational data. Employees should read only the fields and site assignment required for attendance.
- Supervisor site scope must be looked up from trusted assignment data, not accepted from a client parameter.

### Selfies
- Existing public bucket URLs remain compatible during a staged migration.
- Do not remove public policies or make the bucket private until all existing display paths can resolve signed URLs and historical images have a documented transition.
- Replace browser-side bucket-wide list/delete with a scheduled server retention process.

## Automated checks to add before implementation
1. Static check that browser code does not select, render, write or cache `pin_code`.
2. Static check that no service-role key or secret is included in `src/`, `public/`, Vite build output, Android assets or GitHub workflow artifacts.
3. Tests that each role is denied cross-employee and cross-site reads/writes using direct API calls.
4. Tests for inactive/unmapped Auth users, session expiry, replayed offline punch IDs and revoked sessions.
5. Tests for audit records on manual attendance changes, employee provisioning/deactivation and role changes.
6. Regression tests for IST dates, attendance calculations, GPS/geofence, selfie capture, offline queue, auto clock-out and PDF/Excel exports.

## Remaining source-review work

This is the complete first-pass map of the Supabase operations located in the current `public/app.js` scan. Before implementation, review the corresponding UI handlers in `src/index.html`, verify any dynamically invoked operations and confirm the owner-approved delegation boundaries for HR and Supervisor. Then design additive SQL and Edge Functions for an isolated environment only.
