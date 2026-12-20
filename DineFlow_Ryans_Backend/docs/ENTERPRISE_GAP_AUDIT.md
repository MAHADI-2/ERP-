# ENTERPRISE GAP AUDIT — Phase 0 (AS-IS Snapshot)

**Project:** DineFlow_Ryans_Backend (MERN e-commerce, single-company multi-branch ERP)
**Repo root:** `C:\Users\HP\Downloads\DineFlow_Ryans_Backend_FULL\DineFlow_Ryans_Backend`
**Audit date:** 2026-11-18
**Audited against:** Official business model, 13-role structure, 3-layer authorization, role-specific dashboards, connected workflows, task handoff, state machines, finance/reporting, frontend routing, automated testing (the task specification).
**Method:** Source inspection only. No code changes, no migrations, no database writes. Related prior docs: `docs/AUDIT_REPORT.md` (Phase 0 company/branch foundation audit), `docs/ROLE_RESPONSIBILITY_MATRIX.md`, `PROGRESS.md`, `PHASE_1_REPORT.md`–`PHASE_5_REPORT.md`.

---

## 0. Executive summary

The backend is a large Express 5 / Mongoose application (~63 `Service&controller` modules, centralized `src/api.js` router, 71 Mongoose models). The frontend is a Vite + React 19 + React Router 7 SPA in `fontend/vite/`. Much of the enterprise architecture already exists (company/branch/warehouse, assignments, reservations, status history, COD/settlement separation, audit logs, regional access, idempotency, transactions, system settings).

However, measured against the **official specification** in this task, the implementation is only **partially aligned**. The highest-risk gaps are in **role normalization** (employee service accepts only 4 legacy roles while the model holds 13), **permission bypasses** (`requirePermission` bypasses `SUPER_ADMIN`/`BUSINESS_OWNER`; `isAdmin` admits every staff role), and **dashboards** (one generic StaffDashboard shared by all 13 roles instead of 13 role-specific dashboards with real scoped KPIs).

Top risks:
- `src/EmployeeService&controller/employeeService.js:9` — `EMPLOYEE_ROLES = ["admin","manager","sr","marketing"]` blocks creation/invitation/update of the 9 official roles (`business-owner`, `branch-manager`, …, `delivery-coordinator`).
- `src/model/EmployeeAssignment.js:6` — role enum restricted to `["manager","sr","marketing"]`.
- `src/midleware/Authorization/permissionMiddleware.js:260-262` — blanket bypass for `SUPER_ADMIN`/`BUSINESS_OWNER` (dead/misleading since stored roles are kebab-case); contradicts "remove unsafe blanket permission bypasses."
- `src/midleware/Authentication/AUTH.js:51-79` — `isAdmin` admits *every* staff role, so `/employees`, brands, categories, companies, coupons, etc. are writable by warehouse operators, sales reps, etc.
- `fontend/vite/src/page/staff/StaffDashboard.jsx` — single generic dashboard for all roles; no role-specific KPIs, pending tasks, approvals, or work queues.
- Several staff menu routes have no backend route (`/staff/reports`, `/staff/period-close`, `/staff/payments`, `/staff/visits`, `/staff/targets`) → dead links.

## 1. Role structure — current vs. official

| Official role | Codebase role (User.role enum) | Present in `EMPLOYEE_ROLES` (employeeService) | Present in `EmployeeAssignment.role` enum | Notes |
|---|---|---|---|---|
| SUPER_ADMIN | `admin` | ✅ | ❌ | `admin` is the codebase name for SUPER_ADMIN |
| BUSINESS_OWNER | `business-owner` | ❌ | ❌ | |
| BRANCH_MANAGER | `branch-manager` | ❌ | ❌ | |
| OPERATIONS_MANAGER | `operations-manager` | ❌ | ❌ | |
| PRODUCT_MANAGER | `product-manager` | ❌ | ❌ | |
| PROCUREMENT_MANAGER | `procurement-manager` | ❌ | ❌ | |
| WAREHOUSE_MANAGER | `warehouse-manager` | ❌ | ❌ | |
| WAREHOUSE_OPERATOR | `warehouse-operator` | ❌ | ❌ | |
| MARKETING_MANAGER | `marketing-manager` | ❌ | ❌ | legacy `marketing` also stored |
| SALES_REPRESENTATIVE | `sales-representative` | ❌ | ❌ | legacy `sr` also stored |
| CUSTOMER_SUPPORT_AGENT | `customer-support-agent` | ❌ | ❌ | |
| DELIVERY_COORDINATOR | `delivery-coordinator` | ❌ | ❌ | |
| CUSTOMER | `user` | N/A (customer) | N/A | |

Evidence:
- `src/model/User.js:22-27` — `role` enum already contains all 13 official roles + legacy `admin`, `manager`, `sr`, `marketing` + `user`.
- `src/model/User.js:65-71` — `isEmployee()` mixes `admin` and `SUPER_ADMIN` (uppercase `SUPER_ADMIN` never matches stored kebab-case values).
- `src/EmployeeService&controller/employeeService.js:9` — `EMPLOYEE_ROLES = ["admin", "manager", "sr", "marketing"]` used by `listEmployees`, `getEmployee`, `createEmployee`, `updateEmployee`, `listAssignments`, `createAssignment`, `endAssignment`, `toggleEmployee`, `deleteEmployee`, `setEmployeeStatus`, `employeePerformance`. Every one of these rejects the 9 official roles with "Employee not found" / "Invalid employee role".
- `src/model/EmployeeAssignment.js:6` — `role: { enum: ["manager", "sr", "marketing"] }`.
- `src/EmployeeService&controller/inviteService.js:14-30` — `createInvite` accepts any role from the `EmployeeInvite` schema enum (all 13 present), so invitation accepts roles that employee creation/retrieval then cannot represent → inconsistent.

## 2. Permission registry — Layer A

`src/midleware/Authorization/permissionMiddleware.js`:
- `MATRIX_PERMISSION_CODES` (lines 18-31) lists 32 codes.
- `MATRIX_ROLE_PERMISSION_MAP` (lines 33-239) maps 12 role keys to permissions. Reasonably aligned with `docs/ROLE_RESPONSIBILITY_MATRIX.md`, but incomplete vs. `workspaceService.js MENU_BY_ROLE`.

Missing permission codes used in `MENU_BY_ROLE` (`src/EmployeeService&controller/workspaceService.js:8-159`) that are **absent** from `MATRIX_PERMISSION_CODES`:
`company.view`, `branch.view`, `department.view`, `employee.view`, `employee.invite`, `supplier.view`, `supplier.manage`, `cod.view`, `cod.settle`, `return.view`, `warranty.view`, `directive.view`, `directive.manage`, `coupon.view`, `coupon.manage`, `expense.view`, `expense.manage`, `marketing.view`, `settings.view`, `ticket.close`, `stock.transfer.view`, `stock.adjustment.view`, `payment.refund`, `refund.request`, `customer.manage`, `ticket.manage`, `warranty.manage`, `finance.manage`, `refund.pay`, `product.archive`, `product.publish`, `payment.verify`.

Spec requirement: "Do not leave permission strings in the frontend that are absent from the authoritative registry." Currently violated.

`requirePermission` (lines 256-287):
- Lines 260-262 bypass *all* checks for `SUPER_ADMIN` or `BUSINESS_OWNER`. Stored roles are kebab-case (`admin`, `business-owner`), so these never match — the bypass is dead code that contradicts the comment "No hardcoded admin bypass" and the spec requirement to remove blanket bypasses.
- Granular `GranularRole`/`Permission` collections exist (`src/model/GranularRole.js`, `src/model/Permission.js`) and `getPermissionsForGranularRole` is defined but not wired into `requirePermission`.

`src/midleware/Authentication/AUTH.js`:
- `isAdmin` (lines 51-79) admits every staff role (`admin`, `business-owner`, `branch-manager`, `accountant`, `manager`, `sr`, `marketing`, `operations-manager`, `product-manager`, `procurement-manager`, `warehouse-manager`, `warehouse-operator`, `sales-representative`, `marketing-manager`, `customer-support-agent`, `delivery-coordinator`, plus uppercase variants). Used to guard `/employees*`, brands, categories, companies, coupons, warranty admin, chart of accounts, SMS, etc. → any staff role can mutate company configuration.
- `isAdminOrManager = roleIn("admin", "manager")` — legacy only (`admin`, `manager`), used for customers list, expense list.

## 3. Data scope — Layer B

Partial server-side scoping exists:
- `src/OrderService&controller/orderService.js:859-877` `listAll` applies `employeeWarehouseFilter(user)` for non-admin employees.
- `src/DashboardService&controller/dashboardService.js` `getComprehensiveDashboard`, `getOrdersByMetric`, `getInventoryByMetric`, `getTimeseries` apply warehouse/regional filters.
- `src/utils/employeeRegionAccess.js` provides `assertWarehouseAccess`, `assertRegionalScope`, `employeeWarehouseFilter`, `employeeRegionFilter`, `getAssignedWarehouseIds`, `getActiveEmployeeAssignments` (effective-dated: `activeFrom`/`activeTo`/`isActive`).

Gaps:
- `/employees` list (`employeeController.listEmployees` → `employeeService.listEmployees`) has **no company/branch scope** — returns all employees matching `EMPLOYEE_ROLES` regardless of requester's branch.
- `inventoryController.listInventory` and mutation routes use `regionalAccess` + `requirePermission`, but `employeeWarehouseFilter` is applied only in some handlers; cross-warehouse ID manipulation not blocked at every mutation.
- Purchase requests, purchase orders, GRNs, supplier invoices, supplier payments, refunds, COD settlements: scope enforcement varies by controller; not uniformly company/branch/warehouse scoped.
- `requireBranchScope`, `requireWarehouseScope`, `requireRegionScope` middleware exist but are attached to only a subset of routes.

Spec violation: "A user must not access another branch's data by manually changing an ID in an API request." Not uniformly enforced.

## 4. Approval & separation of duties — Layer C

`src/utils/systemSettings.js` defines canonical `DEFAULT_SETTINGS` with approval keys:
`approval.purchase.L1_MAX/L2_MAX`, `approval.refund.L1_MAX/L2_MAX`, `approval.stock.L1_PERCENT/L2_PERCENT`, `approval.campaign.L1_DISCOUNT`, `approval.expense.L1_MAX/L2_MAX`, plus escalation hours, feature flags, shipping, stock, currency, security, audit. `ensureDefaultSettings(companyId)` seeds them on company creation.

Gaps:
- Approval thresholds are documented but the business services (purchase request approve, refund approve, stock adjustment, expense approve) do **not consistently** read thresholds from `SystemSetting` or enforce creator≠approver / approver≠payout-executor separation in all workflows.
- `requirePermission` bypass (Layer A) undermines separation of duties for senior roles.

## 5. Dashboards — single generic dashboard (spec: 13 role-specific)

`fontend/vite/src/page/staff/StaffDashboard.jsx`:
- One `StaffDashboard` used for every role (`/staff/dashboard`).
- Loads `/finance/comprehensive` (if `finance.view`) or `/admin/dashboard/comprehensive` (if `admin`).
- Same 8 stat cards and same quick links for all roles — no role-specific KPIs, pending tasks, approvals, work queues, or alerts.
- `fontend/vite/src/componant/StaffLayout.jsx` renders the workspace menu from `GET /me/workspace`; menu items are generic `ResourceList`/`ResourceDetail` for most routes — no role-specific pages.

No dedicated `/staff/dashboard` backend route exists. Admin dashboards exist at `/admin/dashboard`, `/admin/dashboard/comprehensive`, `/admin/stats`, `/admin/revenue`, `/admin/financial`.

## 6. Workflows

Backend routes/models exist for: product approval (submit/approve/publish/reject/archive/suspend), purchase requests, purchase orders, GRNs, supplier invoices/payments, orders, shipments, COD settlements, returns, refunds, support tickets, expenses, journal entries, picking instructions, campaigns, coupons.

Gaps vs. spec:
- Product creation does **not** directly increase inventory (correct), but replenishment request → purchase requisition → PO handoff not explicitly modeled as connected task handoffs with notifications.
- Three-way matching (PO ↔ GRN ↔ Supplier Invoice) not enforced as a server-side rule; duplicate receipt/payment prevention not explicit.
- Automated external gateway payout is not implemented; refund request/approval/completion, financial-ledger recording, and Return linkage are implemented. Gateway/bank execution and verification remain operational prerequisites.
- COD collection and financial reconciliation are separate (good), but no automated task handoff from Delivery Coordinator → Accountant with overdue/escalation tracking.
- Notifications exist (`/notifications`, mark-read) but workflow task handoff records (source, destination role, entity, status transition, due date, approval requirement, notification status) are not consistently created.

## 7. State machines

`src/OrderService&controller/orderService.js` defines `ORDER_TRANSITIONS` (order status machine). Product, purchase request/order, GRN, stock transfer/adjustment, COD settlement, return, refund, warranty, support ticket, campaign/coupon status machines are **PARTIAL** (per `PROGRESS.md` S3-1 to S3-5). Idempotency keys exist on `Order.idempotencyKey`, `InventoryReservation.referenceKey`, `FinancialTransaction.idempotencyKey`. Transactions used in critical writes (`withTransaction`).

## 8. Frontend routing & navigation

`fontend/vite/src/App.jsx`:
- `/staff/*` routes: `/staff/login`, `/staff/403`, `/staff/dashboard`, `/staff/:resource`, `/staff/:resource/:id` (generic `ResourceList`/`ResourceDetail`).
- Dead staff menu routes (no backend endpoint): `/staff/reports`, `/staff/period-close`, `/staff/payments`, `/staff/visits`, `/staff/targets` (listed in `docs/AUDIT_REPORT.md` §2.3).
- Dead admin route: `/admin/settings` (menu item, no route — actually now added per Phase 1).
- Storefront dead links: `/offers`, `/new-arrival`, `/stores`, `/system-builder`, `/compare` (no Route registered).
- StaffLayout shows a 403-equivalent "Staff portal access only" view for customers (`fontend/vite/src/componant/StaffLayout.jsx:72-83`), and `Staff403.jsx` exists.

## 9. Testing

Test files present (run against `MONGO_URL_TEST` via `mongodb-memory-server` or Atlas):
- `test/phase1-foundation.test.js` — schema/unit + integration (system settings, scoping).
- `test/phase2-rbac.test.js` — RBAC middleware + invite scope. **P2-T3 currently FAILS** in this environment: warehouse-operator gets 200 on `GET /api/v1/employees` because `isAdmin` admits all staff (expects 403).
- `test/phase3-catalog.test.js`, `phase3-features.test.js`, `phase4-procurement.test.js`, `phase5-inventory.test.js`, `phase6-storefront.test.js`, `phase7-payments.test.js`, `phase8-returns.test.js`, `phase9-finance.test.js`, `security-audit.test.js`, `business-integrity.test.js`, `stage1-workspace.test.js`.
- No `lint`, `typecheck`, `seed`, or `build` scripts in backend `package.json`.
- Frontend has `lint` (oxlint) and `build` scripts.
- Test command: `set "NODE_ENV=test" && node --test` (runs all files; heavy parallelism can exhaust memory — `test-concurrency=1` recommended).

No dedicated role/permission regression test covering all 13 roles + customer, data isolation, suspended-employee rejection, or duplicate payment/stock movement prevention exists.

## 10. Files requiring modification (priority)

| File | Problem | Required change |
|---|---|---|
| `src/EmployeeService&controller/employeeService.js` | `EMPLOYEE_ROLES` limited to 4 legacy roles | Expand to all 13 official + legacy roles; backward-compatible |
| `src/model/EmployeeAssignment.js` | role enum `["manager","sr","marketing"]` | Expand enum to all official + legacy roles |
| `src/model/User.js` | `isEmployee()` mixes `admin`/`SUPER_ADMIN` | Canonical role helpers; clean `isEmployee()` |
| `src/midleware/Authorization/permissionMiddleware.js` | Blanket `SUPER_ADMIN`/`BUSINESS_OWNER` bypass; incomplete `MATRIX_PERMISSION_CODES` | Remove bypass; add all missing permission codes |
| `src/midleware/Authentication/AUTH.js` | `isAdmin` admits all staff | Restrict `/employees*` to `employee.manage` permission |
| `src/api.js` | `/employees` routes guarded by `isAdmin` | Guard with `requirePermission("employee.manage")` / `requirePermission("employee.invite")` |
| `src/EmployeeService&controller/workspaceService.js` | Menu/permissions single source; missing permission codes | Align with completed registry |
| `fontend/vite/src/page/staff/StaffDashboard.jsx` | Generic dashboard for all roles | Role-scoped KPIs from real backend endpoint |
| `fontend/vite/src/componant/StaffLayout.jsx` | — | Consume role-aware workspace |
| `fontend/vite/src/App.jsx` | Dead routes | Remove/add backend endpoints for `/staff/reports`, `/staff/period-close`, `/staff/payments`, `/staff/visits`, `/staff/targets` |

## 11. Migration / data notes

- Role values are stored as kebab-case strings (`admin`, `business-owner`, …) in `User.role` and `roles[]`. Legacy `manager`, `sr`, `marketing` may exist in older records and must remain valid (backward compat). Do NOT rename/delete existing DB role values.
- `EmployeeAssignment` has no existing records with the new roles (enum currently too narrow); expanding the enum is additive and safe.
- `SystemSetting` default settings are seeded on company creation (additive).
- No production database writes are part of this audit.

## 12. Status summary (per spec area)

| Spec area | AS-IS | Status |
|---|---|---|
| 13-role structure in model | `User.role` enum complete | PARTIAL (enum OK, service/assignment not) |
| Employee creation/invite/assignment for all roles | blocked to 4 legacy roles | NOT IMPLEMENTED (for 9 roles) |
| Permission registry Layer A | 32 codes + role map | PARTIAL (missing codes, bypass present) |
| Data scope Layer B | partial, inconsistent | PARTIAL |
| Approval/separation Layer C | settings defined, not uniformly enforced | PARTIAL |
| Role-specific dashboards (13) | 1 generic StaffDashboard | NOT IMPLEMENTED |
| Workflows A–H | routes/models exist, handoffs partial | PARTIAL |
| Task handoff + notifications | notifications exist, handoff records partial | PARTIAL |
| State machines | partial | PARTIAL |
| Finance/reporting consistency | comprehensive service exists | PARTIAL (not reconciled per-role) |
| Frontend routing/navigation | dead staff routes exist | PARTIAL |
| Automated tests | many integration tests, no 13-role regression | PARTIAL |
