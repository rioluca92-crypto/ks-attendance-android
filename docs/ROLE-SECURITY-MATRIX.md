# Authentication & Authorization — Role Matrix (Draft)

Status: design only. No live Supabase changes. This matrix is the proposed authorization baseline for the security migration and must be tested against operational workflows before RLS is enabled.

## Separate job role from access role

- Keep `employees.role` as the existing job-role field. Preserve all currently permitted values: `admin`, `supervisor`, `service_engineer`, `technician`, `helper`, `trainee`, `employee`.
- Introduce a separate protected access-role mapping for `admin`, `hr`, `supervisor`, and `employee`.
- Never infer access permissions from a job title, employee-edit form, localStorage, or a client-supplied role.
- A trusted server operation assigns or changes access roles. An employee cannot edit their own access role.

## Proposed access matrix

| Capability | Admin | HR | Supervisor | Employee |
|---|---:|---:|---:|---:|
| View own profile and own attendance | Yes | Yes | Yes | Yes |
| Clock in/out for self | Yes* | Yes* | Yes* | Yes |
| View all employee master records | Yes | Yes | No | No |
| Create/update/deactivate employee | Yes | Yes** | No | No |
| Assign/change access roles | Yes | No | No | No |
| Change own PIN through secure flow | Yes | Yes | Yes | Yes |
| Reset another employee PIN | Yes | Yes** | No | No |
| View all attendance and reports | Yes | Yes | No | No |
| View assigned-site attendance | Yes | Yes | Yes | No |
| Edit attendance records | Yes | No*** | Assigned site only*** | No |
| Manage locations/geofences | Yes | No | No | No |
| Manage holidays | Yes | Yes** | Assigned site only** | No |
| Manage selfie retention/deletion | Server job / Admin-authorized | No | No | No |
| Manage authentication/security settings | Yes | No | No | No |
| Payroll and confidential compensation (future) | Yes | Authorized HR only | No | No |
| Inventory/materials (future) | Yes | As assigned | Assigned project only | Assigned tasks only |

`*` Only if the person is an active employee and the existing operational rules allow the punch. Administrative access does not bypass attendance validation.

`**` Subject to a narrower HR permission set and audit logging. HR must not be able to grant Admin or change access-role assignments.

`***` Attendance corrections require an explicit permission and an audit record (actor, target, before/after values, timestamp, reason). This must not be inferred from screen visibility.

## Enforcement rules

1. RLS and trusted server functions enforce authorization. Hiding buttons is not security.
2. Resolve the signed-in Auth UUID to exactly one active employee record using a protected mapping.
3. Reject inactive employees and unmapped Auth users. Do not trust a client-supplied employee UUID, employee code, access role, or site assignment.
4. Employees can read only their own profile and attendance rows; supervisors can read only records for their assigned site(s); HR/Admin access is explicitly scoped.
5. Mutations use least privilege. Sensitive employee provisioning, deactivation, PIN reset, role changes, attendance corrections, and retention cleanup require trusted server-side authorization.
6. Preserve current attendance calculations, IST behavior, GPS/geofence checks, selfie flow, exports, and offline queue semantics. Offline punches must be re-authorized at sync time; expired or revoked sessions must not silently bypass server checks.
7. Every privileged mutation should be auditable. Do not store PINs, access tokens, or service-role secrets in audit payloads.
8. The current app performs direct table and Storage operations while RLS is disabled. Do not enable RLS until the query/action inventory is complete and every required operation has a tested policy or trusted server endpoint.

## Known current-code risks to address

- Login queries `employees` by `emp_code` + plaintext `pin_code` in the browser.
- Full employee rows (including PIN) are stored in `localStorage.ks_user`.
- Startup trusts the restored localStorage row and its role.
- PIN change, employee create/edit, and PIN display operate directly from the client.
- The staff list displays PIN values.
- Existing Storage bucket `selfies` is public with broad public read/upload/delete policies; it needs a separate signed-URL and retention-cleanup migration.
- Existing auto-cleanup code deletes attendance rows and selfies from the client. These jobs must move to an authorized server-side process before restrictive RLS/Storage policies are enabled.

## Rollout gates

- [ ] Confirm Admin and Supervisor workflows with the business owner.
- [ ] Confirm which named employees receive the HR access role; current database role values do not include HR.
- [ ] Implement server-side credential verification, durable throttling, secure PIN enrollment/reset, and Auth-to-employee mapping.
- [ ] Replace localStorage employee-row persistence with Supabase Auth session persistence plus a minimal profile.
- [ ] Remove PIN from every client query, form, render, cache, and log.
- [ ] Implement and test policies/authorized endpoints for every inventoried operation.
- [ ] Test Admin, HR, Supervisor, Employee, inactive, unmapped, expired-session, offline-sync, and direct-API denial cases.
- [ ] Only then schedule the RLS and Storage rollout.
