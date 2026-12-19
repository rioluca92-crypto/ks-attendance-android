# JavaScript Call-Graph Security Review

**Branch:** `feature/super-app-foundation`  
**Reviewed:** 2026-12-19  
**Source:** `public/app.js` (4,532 lines at review time)  
**Status:** Static source review; not a penetration test and not a production RLS policy.

## Executive summary

The current browser application performs authentication, authorization decisions, privileged data changes, attendance writes, Storage uploads/deletes and retention cleanup directly from the client using the Supabase publishable key. The UI confirmation dialogs and role-based navigation are not security boundaries. The existing implementation must remain unchanged until a separately tested migration is ready.

## Call graph and trusted-operation targets

| UI entry / function | Current downstream work | Required server-side enforcement |
|---|---|---|
| `login()` | Selects `employees` by employee code + plaintext PIN + active flag; stores the entire row in `localStorage.ks_user`; calls `initApp()` | Replace with a server-verified PIN sign-in/enrollment flow; throttle attempts; issue a real Auth session; return only a minimal profile and server-derived access role |
| `changeOwnPin()` / `changeSupervisorPin()` | Compares PIN in browser and updates `employees.pin_code` | Authenticated self-service PIN change with server verification, hashing, throttling and audit |
| `handlePunch()` | Geofence/time checks in browser; selfie upload; inserts or updates `attendance_logs` | Server verifies session, employee ownership, active status, site assignment, punch state, timestamps/rules and upload ownership |
| `enqueueOfflinePunch()` → `syncOfflineQueue()` | Saves local queue; later uploads selfie and inserts/updates attendance using queued employee/site/date/time values | Server must re-authorize at sync time; reject revoked/inactive identities, altered employee IDs, duplicate or invalid transitions; preserve idempotency |
| `submitManualAttendance()` | Supervisor inserts attendance for a selected crew member; clock-out branch updates existing row | Supervisor permission + assigned-site scope; validate target employee/site/date/state; require reason; append immutable audit event |
| `addAttendanceEntry()` | Admin creates or updates attendance rows and calculates duration/status in browser | Admin/explicit attendance-correction permission; server-side calculation/validation; reason and before/after audit |
| `deleteClockEntry()` | Reads a log then deletes it | Prefer soft-delete/void operation with privileged permission, reason and audit; prevent silent erasure |
| `forceClockOutEntry()` | Reads log and updates clock-out, minutes and status | Explicit force-clock-out permission; server timestamp/calculation; reason and audit |
| `saveEditedClockEntry()` | Updates clock times/status for selected log | Same correction permission, server validation and audit as above |
| `addEmployee()`, `saveEditedEmployee()`, `deleteEmployee()` | Direct employee insert/update/delete; includes plaintext PIN and job-role changes | Trusted employee provisioning/deactivation and PIN reset; access-role assignment separated from job role; protect last-admin and account-link integrity |
| `editEmployee()` | Reads full employee row including PIN into browser form | Return only permitted employee fields; never select or expose PIN hashes/secrets |
| `addLocation()`, `saveEditedLocation()`, `deleteLocation()` | Direct site/location insert/update/delete | Admin/site-management permission; validate geofence and shift settings; prevent destructive changes that orphan active records |
| `addHoliday()`, `addSupervisorSiteHoliday()`, `editHoliday()`, `deleteHoliday()`, `deleteSupervisorSiteHoliday()` | Direct holiday insert/update/delete | Admin global scope or supervisor assigned-site scope; validate dates and scope server-side; audit changes |
| `autoCleanOldSelfies()` | Lists up to 1,000 objects and deletes expired objects from public `selfies` bucket | Scheduled trusted cleanup, not a client-triggered operation; enforce retention policy, pagination and audit |
| `autoCleanOldAttendanceLogs()` | Deletes attendance older than three years directly from browser | Scheduled privileged retention job with approved retention policy, pagination and audit; never grant ordinary users table-wide delete |
| `loadAdminDashboard()` | Reads all employees, attendance logs, locations and holidays; triggers both cleanup jobs when online | Server/RLS scope must allow only authorized Admin/HR views; avoid broad client reads; cleanup must be decoupled |
| `loadSupervisorDashboard()` | Reads active crew and attendance for assigned site | Server-derived site assignments and RLS; never trust client `currentLocation` or localStorage role |
| Employee history/dashboard loaders | Read own attendance and related holidays | Auth UUID → employee UUID mapping; enforce own-row access in RLS |

## Key code-level findings

1. `login()` uses direct table lookup against plaintext `pin_code`; no Supabase Auth session is established.
2. The complete employee record is persisted in localStorage. It contains the plaintext PIN and role/site fields. The restored object is used by the UI as the current identity.
3. `initApp()` and role helpers drive presentation, but browser role checks can be bypassed.
4. Offline queue entries include employee ID, employee code, location, date, punch type, timestamp, coordinates and selfie data. Every field must be treated as untrusted at sync.
5. The offline sync path currently performs client-side geofence comparison and does not establish server-side proof that the queued punch belongs to the authenticated employee.
6. Selfie uploads use public URLs. The current bucket/policies are documented separately; do not change bucket visibility or policies until a signed-URL and historical-image migration is tested.
7. Admin dashboard loading triggers destructive retention cleanup from the client. These jobs must be moved to trusted scheduled execution before RLS/storage restrictions are introduced.
8. Confirmation modals improve user experience but do not authorize a database write.

## Recommended trusted-operation boundary

Implement only after an isolated Supabase environment is available:

- **PIN authentication service:** rate-limited, generic failure response, hashed PIN verification, forced reset/enrollment as designed, Auth session issuance.
- **Employee administration service:** provision/deactivate, reset PIN, change job role/site; separate authorization-role mapping; audit every mutation.
- **Attendance command service:** employee clock-in/out, offline replay, supervisor manual attendance, admin correction/force-out/void. Validate every field server-side and use idempotency keys for offline replay.
- **Site and holiday administration:** role and site-scope checks on every write.
- **Retention jobs:** scheduled service-only cleanup for attendance and selfies with explicit retention rules and audit.
- **Read APIs/RLS:** own attendance for employees; assigned-site scope for supervisors; approved HR/Admin scope; no reliance on hidden UI.

## Rollout blockers and safety gates

- The user currently has only one Supabase project. Do not test Auth provisioning, PIN migration, RLS, Storage privacy or destructive cleanup against the live project.
- Obtain a separate Supabase test project (preferred), or a genuinely isolated local Supabase stack / supported preview environment.
- Do not enable RLS on current tables until every direct read/write is covered by tested policies or trusted operations.
- Do not change the public `selfies` bucket until signed URLs, legacy image access and retention cleanup are migrated and tested.
- Preserve existing `employees.role` job-role values. Authorization roles must be a separate server-controlled mapping.
- Do not merge the draft PR, alter live Supabase, change the Android application ID/signing setup, or release an APK as part of this review.

## Review limits

This review traces the main database and Storage paths in `public/app.js`. It does not prove runtime reachability of every handler, inspect every dynamically generated HTML action, or establish a complete policy set. The table above is a migration design aid, not code authorization.
