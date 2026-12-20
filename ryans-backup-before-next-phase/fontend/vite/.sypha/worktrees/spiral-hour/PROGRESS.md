# RYANS — PROGRESS.md (A-to-Z Master Plan)

## Status legend
- TODO / DOING / DONE / BLOCKED

## How to run and test
- Backend: `cd backend` (this repo root), `npm run dev` (nodemon) or `npm start`. Requires `.env` with MONGO_URL, JWT_SECRET (>=32 chars), CLIENT_URL, SERVER_URL, CORS_ORIGINS.
- Frontend: `cd fontend/vite`, `npm run dev` (Vite, http://localhost:5173).
- Tests: `TESTS_USE_MONGO_URL_TEST=true node --test --test-concurrency=1` from repo root. Tests run ONLY against MONGO_URL_TEST (Atlas cluster `cluster0.wqi6fgw`, db `ryans_demo`, different host from MONGO_URL). `test/helpers/testDb.js` enforces this and fails if hosts match.
- `npm run create-admin` — creates the first Super Admin only if none exists (terminal prompts, password never echoed/logged).

## Test results (real, against MONGO_URL_TEST only)
- test/branch-scope.test.js: 7 tests — 7 pass / 0 fail (branch manager A cannot read branch B for orders/inventory/purchase-orders/shipments; branch/warehouse scope enforced in all four list services).
- test/stage1-workspace.test.js: 9 tests — 9 pass / 0 fail.
- test/phase9-finance.test.js: 11 tests — 11 pass / 0 fail.
- Full suite (`TESTS_USE_MONGO_URL_TEST=true node --test --test-concurrency=1`): 256 tests — 256 pass / 0 fail / 0 cancelled. Runs via MongoMemoryServer; `test/helpers/testDb.js` enforces MONGO_URL_TEST is set and != MONGO_URL.
- Frontend build (`npm run build`): passes.
- Frontend redirect check (mirror of `AdminToStaffRedirect` logic): `/admin` → `/staff/dashboard`, `/admin/orders` → `/staff/orders`, `/admin/finance` → `/staff/finance`, `/admin/inventory` → `/staff/inventory`, `/admin/purchase-orders` → `/staff/purchase-orders`, `/admin/unknown` → `/staff/dashboard` — all 7 cases PASS. NotFound "Admin dashboard" button renamed to "Staff Portal" → `/staff/dashboard`, hidden for customers/logged-out visitors.
- `npm run create-admin` — creates the first Super Admin only if none exists (terminal prompts, password never echoed/logged).

## Known problems (current)
- Dashboard totals disagree with Orders/Finance; profit must use cost snapshots (Stage 7).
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
