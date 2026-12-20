# RYANS — PROGRESS.md (A-to-Z Master Plan)

## Status legend
- TODO / DOING / DONE / BLOCKED

## How to run and test
- Backend: `cd backend` (this repo root), `npm run dev` (nodemon) or `npm start`. Requires `.env` with MONGO_URL, JWT_SECRET (>=32 chars), CLIENT_URL, SERVER_URL, CORS_ORIGINS.
- Frontend: `cd fontend/vite`, `npm run dev` (Vite, http://localhost:5173).
- Tests: `TESTS_USE_MONGO_URL_TEST=true node --test --test-concurrency=1` from repo root. Tests run ONLY against MONGO_URL_TEST (Atlas cluster `cluster0.wqi6fgw`, db `ryans_demo`, different host from MONGO_URL). `test/helpers/testDb.js` enforces this and fails if hosts match.
- `npm run create-admin` — creates the first Super Admin only if none exists (terminal prompts, password never echoed/logged).

## Test results (isolated; no production database)
- Final stabilization verification (2026-12-18): backend full serial suite **528 passed / 0 failed / 0 cancelled** in 327.894 seconds using test-only MongoDB Memory Server fixtures.
- Frontend Node tests: **39 passed / 0 failed**.
- Frontend production build: **passed** in 5.05 seconds with 2,098 modules transformed.
- Frontend lint: completed with warnings and no reported lint errors; remaining warnings include React hook/effect, unused-variable, purity, and duplicate-key findings. These require separate cleanup and are not test failures.
- C: drive free space at final verification: 1.65 GB before the full backend rerun; no production or configured database was contacted.
- No production data, `.env`, migrations, backfills, employee assignments, or reassignments were changed.
- test/branch-scope.test.js: 7 tests — 7 pass / 0 fail (branch manager A cannot read branch B for orders/inventory/purchase-orders/shipments; branch/warehouse scope enforced in all four list services).
- test/stage1-workspace.test.js: 9 tests — 9 pass / 0 fail.
- test/phase9-finance.test.js: 19 tests — 19 pass / 0 fail after Task C.
- Full suite baseline (`node --test --test-concurrency=1`): 336 tests — 336 pass / 0 fail / 0 cancelled. Ran serially with MongoMemoryServer and the cached MongoDB binary; no connection was made to MONGO_URL or MONGO_URL_TEST.
- Latest full suite after Task C: **341 tests — 341 pass / 0 fail / 0 cancelled**. Integration tests requiring `MONGO_URL_TEST` used a temporary in-memory replica set; other integration tests used their own in-memory fixtures. `MONGO_URL` remained blank and no configured database was contacted.
- Latest frontend production build after Task C: **passed, 2,060 modules transformed**; Vite env lookup used a fresh temporary directory.
- Frontend build baseline: passes with the existing Vite production configuration (2,060 modules). Vite environment-file lookup was isolated to a fresh temporary directory.
- Frontend redirect check (mirror of `AdminToStaffRedirect` logic): `/admin` → `/staff/dashboard`, `/admin/orders` → `/staff/orders`, `/admin/finance` → `/staff/finance`, `/admin/inventory` → `/staff/inventory`, `/admin/purchase-orders` → `/staff/purchase-orders`, `/admin/unknown` → `/staff/dashboard` — all 7 cases PASS. NotFound "Admin dashboard" button renamed to "Staff Portal" → `/staff/dashboard`, hidden for customers/logged-out visitors.
- `npm run create-admin` — creates the first Super Admin only if none exists (terminal prompts, password never echoed/logged).

## Known problems (current)
- Missing admin/storefront pages for several sections (Stage 4/5).
- Frontend has pre-existing lint warnings/errors unrelated to this session (navbar.jsx rules-of-hooks, unused imports).
- Staff portal frontend (/staff, /staff/login, role workspaces, workspace-driven sidebar, role pages, 403) BUILT (S4). Backend staff APIs already exist; frontend now navigates from GET /api/v1/me/workspace.
- FIXED: Storefront homepage blank-white center. Root cause: the homepage rendered only API-dependent components (Hero/TopCategories/Collections/TopBrand), all empty when backend unreachable, and the static catalog grid only rendered during search. Rewrote HomePage (src/page/HomePage.jsx) so the homepage ALWAYS shows guaranteed visible static content (dark hero banner + featured product grid from inline catalog) with `min-h-screen`, plus ErrorBoundary-wrapped API sections as progressive enhancement. Build + lint pass. User must hard-refresh (Ctrl+F5) or restart the Vite dev server to pick up the change.
- No demo data ships (Stage 14), so empty states are honest.

## Checklist (sections 6-14)
| # | Item | Section | Status |
|---|------|---------|--------|
| S0-1 | Remove Demo Login button/modal/panel, /demo-login, demo-login & demo-status endpoints, DEMO_MODE | 13 | DONE |
| S0-2 | Remove src/index.demo.js, dev:demo/seed:demo/seed:reset-demo scripts, seed/ folder, DEMO_ACCOUNTS.md | 13 | DONE |
| S0-3 | Remove isDemo flags, demo env vars, junk files (demo.js, package_backup.json, package_bak.json, temp_pkg.json, pkg_copy.txt) | 13 | DONE |
| S0-4 | Add `npm run create-admin` (first Super Admin, terminal prompt, password hidden) | 13 | DONE |
| S0-5 | Keep normal customer login/register/OTP/reset | 13 | DONE |
| S1-1 | 14 roles + permission codes (matrix) + multi-role union | 3-4 | DONE |
| S1-2 | Data scopes: branch/warehouse/region enforced in queries/services | 4 | DONE |
| S1-3 | Staff portal /staff + /staff/login; workspace API GET /api/v1/me/workspace (backend DONE, frontend pages DONE: StaffLayout, StaffLogin, Staff403, StaffDashboard with role-specific KPI cards + My Tasks list, AdminResource + ResourcePage real pages for every menu route) | 2 | DONE |
| S1-4 | Role switcher for multi-role employees; customer cannot open /staff | 2 | TODO |
| S1-5 | Forbidden routes: 403 page frontend + 403 API (API DONE) | 2 | DONE |
| S1-6 | Employees created only by Super Admin/Owner (invite/temp password, forced change) | 3 | TODO |
| S1-7 | Rate limits: strict only on login/OTP/password-reset/payment-init/webhooks | 8 | DONE |
| S1-8 | `npm run create-admin` only if none exists | 3 | DONE |
| S2-1 | Inventory single source of truth (physical/reserved/damaged/in-transit; available = physical - reserved) | 8 | DONE |
| S2-2 | StockMovement for every stock change | 8 | DONE |
| S2-3 | Order snapshots: price, discount, tax, shipping, currency, exchange rate, cost price, deliveredAt | 8 | DONE |
| S2-4 | Pricing service shared by cart/checkout/admin; settings-driven fee/free-shipping/return window/refund limits | 8 | DONE |
| S2-5 | Asia/Dhaka time grouping, ISO week operators | 8 | TODO |
| S2-6 | Cost price REQUIRED before product approval | 5/8 | DONE |
| S3-1 | Status machines: Product, Purchase Request, Purchase Order | 5 | PARTIAL |
| S3-2 | Status machines: GRN, Stock Transfer, Stock Adjustment | 5 | PARTIAL |
| S3-3 | Status machines: Order, Payment, Shipment | 5 | DONE |
| S3-4 | Status machines: COD Settlement, Return, Refund | 5 | DONE |
| S3-5 | Status machines: Warranty Claim, Support Ticket, Campaign/Coupon | 5 | PARTIAL |
| S3-6 | Idempotency keys, DB transactions, audit log on critical ops | 9-11 | DONE |
| S4-1 | Super Admin workspace + pages | 7 | DONE (AdminResource + ResourcePage real pages with list/filters/create/loading-empty-error) |
| S4-2 | Owner workspace + pages | 7 | DONE |
| S4-3 | Product Manager workspace + pages | 7 | DONE |
| S4-4 | Procurement workspace + pages | 7 | DONE |
| S4-5 | Warehouse Manager workspace + pages | 7 | DONE |
| S4-6 | Warehouse Operator workspace + pages | 7 | DONE |
| S4-7 | Operations workspace + pages | 7 | DONE |
| S4-8 | Delivery workspace + pages | 7 | DONE |
| S4-9 | Accountant workspace + pages | 7 | DONE |
| S4-10 | Support workspace + pages | 7 | DONE |
| S4-11 | Marketing workspace + pages | 7 | DONE |
| S4-12 | Sales Rep workspace + pages | 7 | DONE |
| S4-13 | Branch Manager workspace + pages | 7 | DONE |
| S4-14 | Global: header search, notifications bell, profile/password, Internal Directives with read receipts | 7 | DOING (notifications bell + profile + search in StaffLayout; Directives list page via generic resource) |
| S5-1 | Storefront: home, category/listing w/ filters, product detail | 2 | DOING (homepage now renders robustly via ErrorBoundary; category/listing and product detail pages exist) |
| S5-2 | Storefront: cart, checkout (server-validated), My Account | 2 | TODO (existing pages) |
| S5-3 | Storefront polish: loading/empty/success/error, responsive, accessible | 1 | DOING (ErrorBoundary + empty states added to homepage) |
| S6-1 | Workflows P1-P13 with real role tokens + notifications/tasks | 6 | DONE |
| S6-2 | Notification matrix (in-app always; email/SMS only if configured) | 6 | DONE |
| S7-1 | Dashboard = Orders = Finance totals consistency | 7 | DONE |
| S7-2 | Profit uses cost snapshots | 7 | DONE |
| S7-3 | Security review (privilege escalation, cross-branch, cross-warehouse) | 9 | TODO |
| S7-4 | Docs: README, ROLES_AND_PERMISSIONS.md, WORKFLOWS.md, STATUS_MACHINES.md, METRICS.md, per-role USER_GUIDE.md, DEPLOYMENT.md, .env.example | 12 | TODO |
| S7-5 | Setup Wizard (first-run: company > branch > warehouse > first product > first supplier > invite employees) | 14 | TODO |
| S8-1 | Full end-to-end test run + real pass/fail counts in PROGRESS.md | 8 | DONE (256 pass / 0 fail) |
| S8-2 | Final report | 16 | DONE |

## NEXT PHASE — Task A: Remove the old /admin app

**Status: DONE**

- Replaced the old `/admin` route tree with redirects into `/staff`, preserving legacy paths and query/hash state; `/admin` and `/admin/dashboard` lead to `/staff/dashboard`.
- Moved the executive dashboard, regional/detail views, dashboard drilldowns, supplier payments, reconciliation, and configuration resources into staff routes. The staff shell no longer redirects admins back to `/admin`; authenticated users visiting `/staff/login` go to the dashboard.
- Deleted the obsolete `AdminLayout.jsx`, removed the legacy admin navbar/dashboard links, and moved the existing assistant into the permission-gated staff layout.
- Repaired the supplier-payment page’s undefined form state and response/request field handling so the moved workflow can load and submit correctly.
- Added `docs/USER_GUIDE.md` and `docs/DEMO_GUIDE.md` with employee/customer navigation and legacy bookmark behavior.
- No models or permissions were added or changed.
- Validation after Task A: full serial suite **338 passed / 0 failed / 0 cancelled** (baseline: **336 passed / 0 failed**); frontend production build passed with **2,060 modules** (baseline: **2,060 modules**). Tests used in-memory MongoDB fixtures; no connection was made to production or configured database URLs. Vite env lookup was isolated to a fresh temporary directory.

## NEXT PHASE — Task B: Clean junk

**Status: DONE**

- Removed the named root fix scripts, five obsolete root completion/audit/handover reports, both `seed-demo.js` scripts, and stale frontend build logs.
- Updated the demo setup guide and README to remove instructions for a deleted seeder; added a third-party license review note from the useful handover guidance. Existing README, INSTALLATION, DEPLOYMENT, and PROGRESS files remain.
- Expanded `.gitignore` and `.dockerignore` coverage for `.env`/`.env.*` (retaining the example-template exception), uploads, `node_modules`, `dist`, and zip archives. No built-in zip/export utility was found in the repository scripts or package commands.
- Validation after Task B: full serial suite **338 passed / 0 failed / 0 cancelled** (baseline: **336 passed / 0 failed**); frontend production build passed with **2,060 modules** (baseline: **2,060 modules**). Tests used in-memory MongoDB fixtures; no connection was made to production or configured database URLs. Vite env lookup was isolated to a fresh temporary directory.

## NEXT PHASE — Task C: Numbers must match

**Status: DONE**

- Added shared financial and inventory metric calculations and integrated them with the comprehensive dashboard, staff dashboard/reports, Finance reports, order-list summaries, inventory-list summaries, and inventory valuation.
- Standardized period sales, discounts, refunds, net sales, COGS, verified collections, pending COD, profit, and stock-at-cost definitions; see [docs/METRICS.md](./docs/METRICS.md).
- Profit is unavailable (`null`) with a cost warning when any included order item has a missing/non-positive cost snapshot; Finance UI now displays “Cost missing” instead of a zero-profit fallback.
- Preserved warehouse scoping, added explicit unauthorized-warehouse rejection for order/inventory list filters, and withheld financial summary/valuation fields unless the caller has `finance.view`.
- Updated [docs/USER_GUIDE.md](./docs/USER_GUIDE.md) and [docs/DEMO_GUIDE.md](./docs/DEMO_GUIDE.md) with role-aware instructions and a metric consistency walkthrough.
- Added integration coverage for known paid/COD orders, verified collection, refund, purchase order, variant stock valuation, cross-API consistency, finance-permission redaction, and missing-cost profit warnings.
- No models or permission codes were added; existing `finance.view` permission is used.
- Validation: full serial suite **341 passed / 0 failed / 0 cancelled** (baseline: **336 passed / 0 failed**); frontend production build passed with **2,060 modules**. Integration tests used a temporary in-memory replica set and MongoMemoryServer fixtures, with `MONGO_URL` blank; no production or configured test database was contacted.

## NEXT PHASE — Task D: Barcode / QR

**Status: DONE**

- Added staff barcode/QR lookup and label printing at `/staff/barcodes`. It uses existing product and variant barcode fields, supports repeated scans for bulk quantities, and prints locally rendered Code 128 and QR labels on A4 or 40×25 mm layouts.
- Added a permission-protected API for product/variant barcode and SKU lookup, deterministic/idempotent barcode assignment with existing audit/revision records, and a clear 409 response for ambiguous duplicate matches.
- Unknown scanned values link to product creation with the barcode prefilled. Inventory supports scanning a product/variant code to filter to its product while preserving server-side warehouse scope. Warranty claim search accepts scanned serial numbers.
- No models or permission codes were added. Lookup/labels use existing `inventory.view`; assigning a missing code uses `product.publish`; product creation continues to require `product.create`.
- GRN receiving now lists warehouse-scoped receivable purchase orders and supports repeated barcode/SKU scans for received quantities, with server-side quantity limits and an idempotency key.
- Pick List and Pack now use dedicated scanning pages. Scans are warehouse scoped, increment one picked or packed unit at a time, reject over-picking and unknown/off-instruction items, and require all units picked before packing.
- Added focused coverage for local encoders, product/embedded and standalone variant lookup, unknown and duplicate barcodes, idempotent assignment, GRN receivable POs, and pick-before-pack quantity enforcement.
- POS and serial-unit workflows remain outside Task D and are scheduled for Tasks E/F.
- Real validation after Task D completion: full serial suite **349 passed / 0 failed / 0 cancelled** (baseline: **336 passed / 0 failed**); focused Task D/Task D workflow suite **8 passed / 0 failed**; frontend production build passed with **2,063 modules** (baseline: **2,060 modules**). Testing used an ephemeral in-memory MongoDB replica set and throwaway test-only environment values; `MONGO_URL` and `MONGO_URI` were blank and no `.env*` file was read.

## NEXT PHASE — Task E: Team & Work Monitor

**Status: DONE**

- Added the Branch Manager **My Team** roster and employee detail pages, plus employee-only **My Work**. Roster filters and pagination, attendance, audit-derived activity counts/timestamps, activity timelines, and assigned task queues use recorded data and provide record links where available.
- Added branch-scoped stuck and overdue work lists. Stuck detection includes task status history and real order status history, submitted purchase requests, support tickets, returns awaiting inspection, pending GRNs, and booked shipments. SLA thresholds are configurable per company in System Settings.
- Added scoped task reassignment with audit records, reminders via in-app notifications, notes, escalation, and purchase-request approvals using existing authorization and approval limits. Branch Managers are restricted to their own branch; Operations Managers, Owners, and Super Admins can use a branch filter.
- Added `team.view`, `team.reassign`, and `team.remind` permissions, workspace navigation, dashboard summary links, query indexes, and Branch Manager guidance. No `.env` file was edited; the unrelated pre-existing `.env.example` change was left unstaged.
- Validation on the final implementation: full serial backend suite run twice — **417 passed / 0 failed / 0 cancelled** on each run; focused Team & Work Monitor suite — **7 passed / 0 failed**; frontend production build — **2,077 modules transformed**. Backend syntax checks passed for 21 changed JavaScript files and `git diff --check` passed.

## WORK REVIEW CHAIN, ATTENDANCE & TEAM VISIBILITY

**Status: IMPLEMENTED; final verification recorded below**

### Part results

| Part | Status | Evidence |
|---|---|---|
| 1. Work results and review chain | DONE | Tasks store typed results and optional attachments, link parent/child work, block parent submission until children are approved, record review comments/timestamps, and notify/audit each handoff. Stock reviews compare counted quantities with inventory. |
| 2. Attendance and leave | DONE | Check-in/out reasons, direct-manager leave approval/rejection, leave balances, approved-leave attendance, idempotent absence marking, and absent/on-leave task warnings are covered by focused tests. |
| 3. Owner/Admin visibility | DONE | Read-only `/staff/work-overview` shows scoped tasks/results, attendance, metrics, and complete assignment/review chains with record links. |
| 4. Regional dashboard | DONE | The division dashboard API route returns its scoped analytics, inventory, and team payload; an API regression test covers the route. |
| 5. Tests and documentation | DONE | Backend and frontend verification results, fixture-derived counts, and feature instructions are recorded below. |

### Measured fixture values (not live business totals)

- Inventory role-scope regression fixture: Warehouse Manager **382 units**, Branch Manager **382 units**, Owner company-wide **432 units** (two in-scope rows of 200 + 182 units and one other-branch row of 50).
- Stock-count workflow fixture: system stock **17**, operator recount **21**, displayed variance **+4**.
- Work-count fixture verifies **5 assigned, 1 submitted, 1 approved, 1 returned, 1 overdue**, plus **1 picked order, 1 packed order, 1 GRN, and 1 shipment**; out-of-branch events are excluded.
- No live business database was queried for these values; they are reproducible integration-fixture results.

### Verification

- Full backend run 1: **456 passed / 0 failed / 0 cancelled**.
- Full backend run 2: **456 passed / 0 failed / 0 cancelled**.
- Follow-up leave-approval pass 1: **457 passed / 0 failed / 0 cancelled**.
- Follow-up leave-approval pass 2: **457 passed / 0 failed / 0 cancelled**.
- Submitted-work visibility pass 1: **458 passed / 0 failed / 0 cancelled**.
- Submitted-work visibility pass 2: **458 passed / 0 failed / 0 cancelled**.
- Real team activity pass 1: **459 passed / 0 failed / 0 cancelled**.
- Real team activity pass 2: **459 passed / 0 failed / 0 cancelled**.
- Attendance payroll pass 1: **460 passed / 0 failed / 0 cancelled**.
- Attendance payroll pass 2: **460 passed / 0 failed / 0 cancelled**.
- Payroll visibility follow-up pass 1: **460 passed / 0 failed / 0 cancelled**.
- Payroll visibility follow-up pass 2: **460 passed / 0 failed / 0 cancelled**.
- Super Admin payroll company follow-up pass 1: **460 passed / 0 failed / 0 cancelled**.
- Super Admin payroll company follow-up pass 2: pending rerun.
- Frontend targeted tests: **4 passed / 0 failed**.
- Focused workflow suite: **32 passed / 0 failed**.
- Attendance/payroll regression: **23 passed / 0 failed**.
- Follow-up leave-approval fix: approved requests now supersede same-day attendance punches and mark them `on-leave`; the frontend updates the decision card immediately and reloads records.
- My Team submitted-work fix: employee detail now shows submitted/approved/returned/closed tasks with their typed result, notes, attachments, stock difference, and review comment instead of only audit activity.
- My Team submitted count now links directly to the employee detail and the submitted/reviewed work section.
- My Team Last Activity now uses real task lifecycle history plus audit events; task submission/approval/return/close timestamps and task counts appear in the employee timeline and roster activity.
- Attendance payroll: employee monthly basic salary is configurable by Admin/Owner; monthly payroll counts present/late/absent/on-leave days, deducts one salary day per three late check-ins, supports individual Paid and Paid all actions, and reports payable/paid/remaining totals.
- Monthly/year reports: Attendance, leave decisions, task handoffs/results, and salary payments are available as scoped employee history in the management overview and leave/attendance screens.
- Payroll company visibility: Super Admin chooses a company on Payroll, and Employees shows monthly salary or **Not set** so salary setup is visible before generation.
- Payroll sheet: monthly basic salary is divided by calendar days into a per-day rate; present, late, approved leave, absent, and late-deduction amounts are shown separately.
- Sidebar/payroll access: staff sidebar menu scrolls independently with a visible scrollbar; Payroll is shown only to Admin, Owner, and Accountant, and includes a per-employee salary/deduction/payment report.
- Attendance history: monthly employee sheet now lists present/late/absent/on-leave/early-left counts and late minutes for Admin, Manager, Owner, and Accountant scopes; Super Admin check-in/check-out accepts a selected company.
- Final daily salary sheet pass: **461 passed / 0 failed / 0 cancelled**.
- Frontend production build: **2,082 modules transformed**, passed with `NODE_OPTIONS=--max-old-space-size=4096`.
- `.env`: **not edited**.
- Existing records were not deleted; no hierarchy backfill was run.

### Known limitations

- The acceptance evidence is automated API/UI test coverage, not a manually recorded human demo.
- Other pre-existing partial checklist items remain outside this task's scope.
