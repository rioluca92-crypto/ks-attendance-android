# KS Electro Solutions Super App — Internal Roadmap

## Product scope
- Internal single-company workspace for KS Electro Solutions.
- Clients: Android, iOS and Web. Timezone: Asia/Kolkata (IST).
- Existing Supabase attendance tables remain the source of truth. Preserve employee, supervisor and admin flows, GPS/geofence, selfie, offline punch queue, attendance calculations and exports.

## Phase 1 — Super App foundation
- Add an Admin-facing module hub and link existing Staff Directory, Site Management and Attendance tools.
- Do not change existing attendance queries/tables. New modules stay unavailable until schema, authorization and workflows are implemented and tested.

## Phase 2 — HR & Workforce
- Employee master, employment history, departments, designations, branches/sites, joining/exit records and document checklist.
- Role/permission matrix for Admin, HR, Supervisor and Employee.
- Sensitive identity and bank data restricted by server-side Supabase RLS.

## Phase 3 — Payroll & Finance
- Salary profiles (component-based or fixed gross), configurable OT rates, attendance-linked payroll, advances, deductions and payslips.
- Statutory calculations must be validated against current rules and applicability before production use.

## Phase 4 — Projects, Inventory & Material Control
- Project records and project/site assignments.
- Material catalogue, stock receipts, issue/return, transfer, consumption and stock ledger.
- Coach/asset-level electrical material handover registers for electrical items, cable, stripping material and equipment, with stripping/submission dates and witness sign-off.

## Phase 5 — Tasks & Work Orders
- Assignments, due dates, priorities, evidence attachments, progress and supervisor approvals.

## Phase 6 — Expenses & Procurement
- Expense claims, petty cash, purchase requests, quotations, purchase orders, vendors and approvals.

## Phase 7 — Documents, Communication & Analytics
- Controlled company documents, announcements, internal notices, audit trail and management reporting.

## Platform delivery
- Android: retain current Capacitor build and signing identity.
- iOS: add Capacitor iOS and an Xcode/macOS build workflow; Apple developer credentials are needed for signing/distribution.
- Web: responsive browser/PWA build, secure HTTPS hosting and same Supabase authorization policies.
- Never change the distributed Android app ID or signing key.

## Security gates before database changes
1. Inspect live Supabase schema, relationships, existing RLS and storage policies.
2. Design additive SQL migrations with indexes, foreign keys and audit fields.
3. Enable RLS on every new business table and implement role-specific policies.
4. Keep employee/supervisor data separate from HR/payroll secrets.
5. Test with Admin, HR, Supervisor and Employee accounts.
6. Never place a service-role key in a client app.

## Non-regression acceptance
- Existing logins, clock-in/out, GPS, geofence, selfie, offline queue, IST rules, history and PDF/Excel/CSV exports remain working.
- Existing Android signed-release workflow continues.
- Enable new modules only after schema, RLS and end-to-end tests pass.
