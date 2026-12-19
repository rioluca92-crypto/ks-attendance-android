# UI Event Handler Security Inventory

**Branch:** `feature/super-app-foundation`  
**Reviewed:** 2026-12-19  
**Scope:** inline event handlers in `src/index.html` and event listeners in `public/app.js`.

## Inventory summary

- Inline event attributes found: **78**.
- Distinct application handler functions referenced: **50** (excluding DOM helper calls).
- Dynamic event listener registrations found in `public/app.js`: **6**.
- Event types registered dynamically: `error`, `focus`, `online`, `pageshow`, `unhandledrejection`, `visibilitychange`.

The HTML currently wires UI actions directly to global JavaScript functions. This inventory is a source-review aid; it does not prove that any handler is protected by a backend policy.

## Handler groups and required enforcement

### Authentication and session

Handlers: `login`, `logout`, `changeOwnPin`, `changeSupervisorPin`.

Authentication, PIN handling and session restoration are currently client-driven; treat as critical migration targets.

### Employee attendance

Handlers: `initiatePunch`, `confirmPendingPunch`, `syncOfflineQueue`, `refreshGPS`, `openHistoryDrawer`, `exportMyAttendancePDF`, `exportMyAttendanceReport`, `showEmpTab`, `openSelfieDrawer`, `startCamera`, `captureSelfie`, `cancelSelfieDrawer`, `closeEmpPanels`.

Attendance writes, selfie uploads, offline replay and personal history require server-side ownership checks and revalidation at sync time.

### Supervisor operations

Handlers: `submitManualAttendance`, `addSupervisorSiteHoliday`, `loadSupervisorSelfHistory`, `exportSupervisorAttendancePDF`, `exportSupervisorAttendanceXLSX`, `changeSupervisorPin`, `setSupervisorSection`, `switchSupMenuTab`, `refreshSupervisorGPS`.

Manual attendance and site holiday changes are privileged; enforce assigned-site scope and explicit permissions on the server.

### Admin operations

Handlers: `loadAdminDashboard`, `addAttendanceEntry`, `saveEditedClockEntry`, `addLocation`, `saveEditedLocation`, `addEmployee`, `saveEditedEmployee`, `addHoliday`, `exportSiteWorkbook`, `exportCSV`, `exportHRMasterWorkbook`, `loadAdminLogsForDate`, `applyAdminLogFilters`, `renderStaffList`, `fillCurrentCoords`.

Employee provisioning/deactivation, role changes, attendance corrections, location changes and broad exports require server authorization and audit logging.

### Navigation and UI

Handlers: `switchTab`, `resolveConfirmModal`, `closeSelfieModal`, `closeEditLogModal`, `closeEditEmpModal`, `closeEditSiteModal`, `clearGlobalError`, `togglePinVisibility`, `requestEnableLocation`, `fillEditSiteCoordsFromGPS`.

UI navigation/visibility is not an authorization boundary; hidden panels and disabled buttons must not be relied on for data protection.

## High-risk boundaries

1. **Do not treat client-side role checks as security.** A user can call exposed functions or Supabase APIs outside the visible UI.
2. **Do not enable RLS yet.** Existing direct reads/writes and Storage usage must first be covered by tested policies and trusted operations.
3. **PIN and session handling remain unsafe in the current implementation.** The existing client reads PIN values, stores the employee object in local storage and makes authorization decisions using client-restored state. This is documented security debt, not fixed by this inventory.
4. **Attendance correction and manual entry** must require a server-verified access role, scoped site permission, reason and audit record.
5. **Employee and location administration** must be restricted to trusted server-side operations; never accept a client-supplied role as proof of authority.
6. **Offline punch sync** must re-check active employee status, session validity, site scope and punch rules at the time the server receives the queued punch.
7. **Selfie uploads and cleanup** must remain compatible with the existing app until signed-URL handling, historical image access and cleanup authorization are migrated and tested.

## Remaining review / rollout gates

- This is a first-pass static inventory of inline UI handlers and dynamic event-listener registrations, not a complete call-graph or penetration test.
- Dynamic HTML created by JavaScript may add further event handlers; audit generated markup and all function definitions before production policy design.
- Map each privileged handler to a specific trusted Edge Function or protected database operation.
- Test every role, inactive account, expired session, direct API request, offline replay, and cross-site access in an isolated Supabase environment.
- Keep the current live login and RLS configuration unchanged until the isolated test environment passes and a rollback plan is approved.
