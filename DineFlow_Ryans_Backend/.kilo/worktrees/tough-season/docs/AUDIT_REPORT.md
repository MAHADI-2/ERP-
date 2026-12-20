# AUDIT REPORT — Phase 0 (AS-IS Snapshot)

**Project:** DineFlow_Ryans_Backend (MERN e-commerce, single-company multi-branch ERP)
**Repo root:** `C:\Users\HP\Downloads\DineFlow_Ryans_Backend_FULL\DineFlow_Ryans_Backend`
**Audit date:** 2026-11-16
**Scope:** Report only. No code changes, no migrations, no database writes.
**Audited against business model:** Single company, multiple branches/warehouses/employees. Products belong to COMPANY (company-wide, NOT branch-scoped). Markets: Bangladesh + International (multi-currency, country tax). NOT multi-vendor marketplace.

---

## 0. Executive summary

The backend is a large, feature-complete Express 5 / Mongoose application organized into ~63 feature `Service&controller` folders with a centralized `src/api.js` router and 71 Mongoose models in `src/model/`. The frontend is a Vite + React 19 + React Router 7 SPA in `fontend/vite/`.

The codebase already implements much of the target enterprise architecture described in `ENTERPRISE_ECOMMERCE_ARCHITECTURE.md` (assignments, reservations, status history, COD settlement separation, audit logs, regional access, idempotency, transactions). However, the audited business model is only PARTIALLY reflected:

| Business model requirement | AS-IS state |
|---|---|
| Single company | `Company` model exists; users carry `company` ref (Phase 1 field present) |
| Multiple branches/warehouses/employees | `Branch`, `Warehouse`, `EmployeeAssignment`, regional access exist |
| Products company-wide (NOT branch-scoped) | **GAP:** `Product` has NO `company` field — products are global, which matches "company-wide" but there is no company scoping/enforcement on product reads/writes |
| Multi-currency (BDT + International) | `CurrencyConfiguration` + order `currency`/`exchangeRate` snapshots exist; product `price` is a single number with no per-currency pricing |
| Country tax | `TaxConfiguration`/`CountryConfiguration` exist; order `taxRate`/`taxAmount` are plain numbers not derived from country config at checkout |
| NOT multi-vendor | Confirmed — no vendor/seller marketplace concept; supplier model is for procurement only |

**Top risks:** committed local `.env` containing real credentials (MongoDB URI+password, Resend API key, SSLCommerz store id/password); no refresh-token mechanism; JWT secret validation only fails-closed in production; `isStaffRequest` parses the JWT signature-unverified for rate-limit bucketing; some staff frontend menu routes have no dedicated backend route; dashboard profit consistency flagged as TODO in `PROGRESS.md`.

---

## 1. Architecture diagram (current)

```mermaid
graph TD
  subgraph Client
    WEB[Storefront React SPA<br/>fontend/vite<br/>localhost:5173]
    STAFF[Staff Portal React SPA<br/>/staff routes<br/>localhost:5173]
  end

  subgraph API_Gateway[Express 5 backend<br/>src/index.js -> app.js -> api.js]
    MW[Middleware<br/>AUTH / roleIn / regionalAccess<br/>express-rate-limit / helmet / cors]
    RT[Route registry<br/>src/api.js ~180 routes]
  end

  subgraph SERVICES[Service & controller layer<br/>src/*Service&controller/]
    PC[Product / Cart / Checkout]
    ORD[Order / Payment / Shipment]
    PUR[Purchase / GRN / Supplier]
    INV[Inventory / Stock Movement]
    FIN[Finance / Accounting / COD Settlement]
    EMP[Employee / Workspace / Permissions]
    REG[Regional: Division/District/Upazila/Warehouse]
    OTH[Marketing, Coupons, Returns, Warranty, ...]
  end

  subgraph DATA[MongoDB<br/>src/model/ 71 models]
    USR[(User - customer + employee)]
    PRD[(Product)]
    ORD2[(Order + OrderStatusHistory)]
    INV2[(Inventory + StockMovement + InventoryReservation)]
    PAY[(PaymentTransaction)]
    COM[(Company / Branch / Warehouse)]
    GEO[(Division / District / Upazila)]
    FIN2[(FinancialTransaction / JournalEntry / ChartOfAccount)]
    RET[(Return / Refund / CodSettlement)]
  end

  WEB -->|REST /api/v1 + /api/payment| API_Gateway
  STAFF -->|REST /api/v1 + GET /me/workspace| API_Gateway
  API_Gateway --> MW
  MW --> RT
  RT --> SERVICES
  SERVICES --> DATA
  SERVICES -.-> SSL[SSLCommerz gateway<br/>online payments]
  SERVICES -.-> RESEND[Resend / SMTP<br/>transactional email]
  SERVICES -.-> TWILIO[SMS gateway<br/>optional]
```

**Technology stack:**
- Backend: Node.js (ES modules), Express 5.2.1, Mongoose 9.9.4, jsonwebtoken, bcryptjs, nodemailer, resend, sslcommerz-lts, pdfkit/pdf-lib, multer, helmet, cors, express-rate-limit, morgan, validator
- Frontend: React 19.2.8, React Router 7.18.4, Vite 8.3.0, Tailwind CSS v4, axios, lucide-react, three.js
- Scripts: `dev` (nodemon), `start`, `create-admin`, `test` (node --test). No `seed`, `lint`, `typecheck`, `build` scripts in backend package.json despite README referencing `npm run seed`.

---

## 2. Module inventory

### 2.1 Backend feature modules (src/*Service&controller/)

| Module | Routes | Status | Notes |
|---|---|---|---|
| auth | register, login, OTP, forgot/reset, me, addresses, avatar | WORKING | Full customer auth flow |
| userService&controller | workspace, staff gate | WORKING | GET /me/workspace drives staff sidebar |
| brands | CRUD, top, featured, by-category | WORKING | |
| categories | tree, menu, top, CRUD | WORKING | |
| products | list, filters, collections, suggest, flash-sale, CRUD, approval workflow, price-history, sales-history, profit-margin | WORKING | Approval: submit/approve/publish/reject/archive/suspend |
| cart | get/add/update/clear | WORKING | Server-validated stock via Inventory |
| wishlist | get, toggle | WORKING | |
| compare | GET /compare | PARTIAL | Minimal implementation |
| orders | create, my, list-all, status, cancel, pay, history, payments, invoice, voucher | WORKING | Full lifecycle + COD separation |
| payments | init, success, fail, cancel, ipn (x2 routers) | WORKING | SSLCommerz; duplicate router at /api/payment and /api/v1/payment |
| returns | request, list, window, status, inspection, resolution, close | WORKING | |
| refunds | list, get, cap, create, approve, reject, process, complete, fail | WORKING | Approved ≠ completed modeled |
| cod-settlements | list, pending, get, create, remittance, verify, dispute | WORKING | |
| coupons | validate, CRUD | WORKING | |
| banners | list, CRUD | WORKING | |
| alerts | subscribe, list, remove | WORKING | |
| warranty | check, my, claims, admin, analytics | WORKING | |
| pc-builder | check, options, share, save, my, add-to-cart, remove | WORKING | |
| cc-builder | slots, check, options, share, save, my, add-to-cart, remove | WORKING | |
| dashboard | admin dashboard, comprehensive, stats, revenue, financial, drill-downs | WORKING | Backend + AdminDashboard.jsx present |
| pricing | shipping quote, config | WORKING | Shared service used by cart/order |
| inventory | list, stock-in/out/transfer/adjust/reserve/release/damaged/returned, movements, low-stock | WORKING | Idempotency keys required |
| reconciliation | reconciliation report | WORKING | |
| regional | divisions/districts/upazilas/warehouses CRUD + assign manager | WORKING | |
| employees | CRUD, performance, assignments | WORKING | |
| customers | list, get, orders, block | WORKING | |
| marketing/campaigns | CRUD, analytics | WORKING | |
| directives | list, create, read, delete | WORKING | |
| notifications | list, mark read | WORKING | |
| sms | config, send | WORKING | Backend present; provider optional |
| expenses | categories CRUD, expenses CRUD, summary | WORKING | |
| finance | comprehensive, sales, outstanding, warehouse-performance, verify | WORKING | |
| audit-logs | list | WORKING | Admin only |
| suppliers | CRUD, purchase-history, payments, outstanding | WORKING | |
| purchase-requests | CRUD, submit, approve, reject, delete | WORKING | |
| purchase-orders | CRUD, submit, approve, reject, send, cancel, analytics, PDF | WORKING | |
| grns | list, get, create, quality-inspection, cancel, delete, analytics | WORKING | |
| supplier-payments | CRUD, summary | WORKING | |
| couriers | CRUD, config | WORKING | |
| shipments | CRUD, status, delivery-attempt, cod-collect, settle-cod, cancel, analytics, public track | WORKING | |
| webrtc | calls CRUD/offer/answer/ice/status | WORKING | |
| companies | CRUD, toggle-active | WORKING | |
| branches | CRUD, assign manager | WORKING | |
| departments | CRUD | WORKING | |
| currencies | CRUD | WORKING | |
| taxes | CRUD | WORKING | |
| countries | CRUD | WORKING | |
| settings | CRUD | WORKING | |
| permissions | seed, CRUD | WORKING | Granular roles + employee role assignment |
| stock-valuation | product/warehouse/company/low-stock | WORKING | |
| po-pdf | download PO PDF | WORKING | |
| product-csv | export/import CSV | WORKING | |
| supplier-catalog | CRUD, supplier costs | WORKING | |
| supplier-invoices | CRUD, payment, summary | WORKING | |
| customer-groups | CRUD | WORKING | |
| shipping-zones | CRUD | WORKING | |
| chart-of-accounts | CRUD | WORKING | |
| journal-entries | list, create, approve, post | WORKING | |
| support-tickets | CRUD, assign | WORKING | |
| customer-tasks | CRUD | WORKING | |
| cash-bank-accounts | CRUD | WORKING | |
| cities | CRUD | WORKING | |
| delivery-zones | CRUD | WORKING | |
| wholesale-pricing | CRUD | WORKING | |
| picking-instructions | CRUD | WORKING | |
| bi-analytics | return-rate, retention, repeat-purchase, turnover, aging, supplier/delivery/branch performance | WORKING | |

### 2.2 Frontend pages (fontend/vite/src/page/)

Storefront: HomePage, Category, ProductPage, BrandPage, BrandsPage, CartPage, CheckoutPage, PaymentResultPage, OrdersPage, ProfilePage, LoginPage, Register, RelatedProductsPage, WishlistPage, TrackShipment, ReturnRequestPage, NotFound.

Admin: AdminDashboard, AdminOrders, AdminInventory, AdminRegions, AdminRegionalDashboard, AdminEmployees, AdminCustomers, AdminMarketing, AdminFinance, AdminDirectives, AdminSuppliers, AdminPurchaseRequests, AdminPurchaseOrders, AdminGRNs, AdminSupplierPayments, AdminCouriers, AdminShipments, AdminReturns, AdminWarrantyClaims, AdminDrilldown, AdminRefunds, AdminCodSettlements, AdminReconciliation.

Staff: StaffDashboard, StaffLogin, Staff403, ResourceList (generic), ResourceDetail (generic).

### 2.3 Dashboard menu items (ALL listed, with status)

**Admin top-bar menu (navbar.jsx AdminNavbar) — 18 items:**
1. Dashboard — WORKING (`/admin/dashboard`, backed by `/admin/dashboard/comprehensive`)
2. Orders — WORKING (`/admin/orders`)
3. Inventory — WORKING (`/admin/inventory`)
4. Regions — WORKING (`/admin/regions`)
5. Employees — WORKING (`/admin/employees`)
6. Customers — WORKING (`/admin/customers`)
7. Marketing — WORKING (`/admin/marketing`)
8. Finance — WORKING (`/admin/finance`)
9. Directives — WORKING (`/admin/directives`)
10. Suppliers — WORKING (`/admin/suppliers`)
11. Purchase Requests — WORKING (`/admin/purchase-requests`)
12. Purchase Orders — WORKING (`/admin/purchase-orders`)
13. Goods Receiving — WORKING (`/admin/grns`)
14. Supplier Payments — WORKING (`/admin/supplier-payments`)
15. Courier Providers — WORKING (`/admin/couriers`)
16. Shipments — WORKING (`/admin/shipments`)
17. Returns — WORKING (`/admin/returns`)
18. Warranty Claims — WORKING (`/admin/warranty-claims`)
19. Settings — WORKING (route `/admin/settings` exists in menu; no dedicated Route in App.jsx → PARTIAL/DEAD link)

**Staff workspace menu (workspaceService.js MENU_BY_ROLE) — admin role shows 34 items; filtered by permissions per role:**
- Dashboard, Company, Branches, Warehouses, Departments, Employees, Roles & Permissions, System Settings, Products, Categories & Brands, Inventory, Purchase, Orders, Shipments, Finance, Refunds, COD Settlements, Returns, Warranty Claims, Suppliers, Expenses, Coupons, Customers, Support Tickets, Marketing, Directives, Audit Log
- Role-specific: Receiving/GRN, Stock Transfers, Stock Adjustments, Return Inspection, Pick List, Pack, Ready for Dispatch, My Customers, Create Order, Visits & Follow-ups, Targets, Campaigns, Coupons, Payment Verification, Refunds to Pay, Supplier Payables, Chart of Accounts, Journal Entries, Period Close, Courier Providers, COD Collection, Dispatch Queue

**Routes with NO dedicated backend endpoint (dead/placeholder frontend links):**
- `/staff/reports` — no `/reports` route in api.js
- `/staff/period-close` — no route
- `/staff/payments` — no route (accountant "Payment Verification")
- `/staff/visits` — no route (sales rep)
- `/staff/targets` — no route (sales rep)
- `/admin/settings` — no route in api.js (settings are under `/settings`)
- Navbar storefront links `/offers`, `/new-arrival`, `/stores`, `/system-builder` — no Routes registered in App.jsx (dead links)
- Compare page — route `/compare` missing from App.jsx (dead), compareController is minimal

**Dashboard data consistency:**
- `PROGRESS.md` (S7-1/S7-2): "Dashboard totals disagree with Orders/Finance; profit must use cost snapshots" — TODO. AdminDashboard computes `fin.netProfit` from `/admin/dashboard/comprehensive`; not cross-verified against Orders/Finance.

---

## 3. Database relationship diagram

```mermaid
erDiagram
  COMPANY ||--o{ BRANCH : contains
  COMPANY ||--o{ USER : employs
  BRANCH ||--o{ WAREHOUSE : hosts
  BRANCH ||--o{ EMPLOYEE_ASSIGNMENT : scopes
  WAREHOUSE ||--o{ INVENTORY : stores
  DIVISION ||--o{ DISTRICT : contains
  DISTRICT ||--o{ UPAZILA : contains
  UPAZILA ||--o{ WAREHOUSE : serves
  USER ||--o{ EMPLOYEE_ASSIGNMENT : receives
  USER ||--o{ ORDER : places
  USER ||--o{ CART : owns
  USER ||--o{ WISHLIST_ITEM : owns
  USER ||--o{ ADDRESS : has
  BRAND ||--o{ PRODUCT : brands
  CATEGORY ||--o{ PRODUCT : categorizes
  PRODUCT ||--o{ PRODUCT_VARIANT : variants
  PRODUCT ||--o{ INVENTORY : stocked_as
  PRODUCT ||--o{ STOCK_MOVEMENT : changes
  PRODUCT_VARIANT ||--o{ INVENTORY : stocked_as
  ORDER ||--o{ ORDER_ITEM_SNAPSHOT : contains
  ORDER ||--o{ PAYMENT_TRANSACTION : attempts
  ORDER ||--o{ ORDER_STATUS_HISTORY : tracks
  ORDER ||--o{ INVENTORY_RESERVATION : reserves
  ORDER ||--o{ RETURN : may_have
  ORDER ||--o{ COUPON_REDEMPTION : redeems
  ORDER ||--o{ SHIPMENT : ships
  ORDER ||--o{ FINANCIAL_TRANSACTION : generates
  INVENTORY ||--o{ INVENTORY_RESERVATION : allocates
  INVENTORY ||--o{ STOCK_MOVEMENT : records
  WAREHOUSE ||--o{ STOCK_MOVEMENT : records
  SUPPLIER ||--o{ PURCHASE_ORDER : supplies
  PURCHASE_ORDER ||--o{ GOODS_RECEIVED_NOTE : receives
  SUPPLIER ||--o{ SUPPLIER_INVOICE : bills
  COUPON ||--o{ COUPON_REDEMPTION : redeemed_by
  USER ||--o{ SUPPORT_TICKET : raises
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ AUDIT_LOG : performs

  %% Conceptual subdocuments (embedded, not separate collections)
  ORDER_ITEM_SNAPSHOT }o--|| PRODUCT : references
  ORDER_ITEM_SNAPSHOT }o--|| PRODUCT_VARIANT : references
```

**Company scoping gap:** `PRODUCT` has no `company` reference — contradicts "products belong to COMPANY" only if multi-company is ever enabled; for single-company it is effectively company-global. No branch/warehouse field on Product either (matches "NOT branch-scoped").

---

## 4. Auth & RBAC (inspection)

- **Auth:** JWT access token signed with `config.SECRET_PASS` (`JWT_SECRET` env), 7-day expiry (`JWT_EXPIRES_IN`). OTP-based register/login (Resend email; Twilio optional). Password hashed with bcryptjs (cost 10). No refresh token, no token rotation, no blacklist/revocation list.
- **Session:** Stateless JWT; `req.user` populated by `AUTH` middleware (`src/midleware/Authentication/AUTH.js:13`). `optionalAUTH` never fails.
- **RBAC:** `User.role` enum (user, admin, manager, sr, marketing, business-owner, branch-manager, operations-manager, product-manager, procurement-manager, warehouse-manager, warehouse-operator, sales-representative, marketing-manager, accountant, customer-support-agent, delivery-coordinator) + `roles[]` multi-role array + `GranularRole`/`Permission` collections + `ROLE_PERMISSION_MAP` default matrix.
- **Middleware:** `isAdmin`, `isEmployee`, `roleIn(...)`, `isCustomer`, `isAdminOrManager`, `regionalAccess`, `requirePermission`, `requireAnyRole`, `requireCompanyScope`.
- **Regional scope:** `EmployeeAssignment` (effective-dated) + legacy `assignedDivision/District/Upazila/Warehouse` on User. Admin bypasses. `regionalAccess` compares client-supplied IDs against assignments.
- **Rate limiting:** staff GET 3000/15min; anonymous 100/15min; auth 20/15min; payment 30/15min. `isStaffRequest` decodes JWT **without signature verification** purely for bucketing (documented, but a trust boundary).
- **CORS:** configured origins + any `sslcommerz.com` host allowed; credentials: true.

**Security findings:**
1. **Committed credentials in local `.env`** — MongoDB URI with password, Resend API key, SSLCommerz store ID/password present in the working tree `.env`. `.env` IS in `.gitignore` (good), but values exist locally and must never be committed or quoted in this report.
2. **No refresh-token / rotation / revocation** — stolen access token valid for full 7 days.
3. **JWT secret policy:** fails closed only in production; development warns and continues. Weak-secret detector present.
4. **`isStaffRequest`** trusts an unverified JWT payload for rate-limit bucketing.
5. **CORS** allows all `*.sslcommerz.com` origins (webhook necessity) — acceptable but broad.
6. **No request signing/secret exposure in frontend:** `VITE_API_BASE_URL` only; no keys in frontend code (confirmed).
7. **Error handler** hides stack traces in production (good).
8. **Audit writes** are best-effort in places (per ENTERPRISE doc) — not always in the same transaction.

---

## 5. Trace: product → cart → checkout → order → payment → shipment

1. **Product:** `GET /products` (catalog), `GET /products/:idOrSlug`. Price = `effectivePrice()` (flash sale > discountPrice > price). Stock source-of-truth = `Inventory` per product/warehouse; `Product.stock` is derived fallback.
2. **Cart:** `POST /cart` → `cartService.addItem` validates `availableFor()` (Inventory physical − reserved − inTransit, fallback Product.stock). `GET /cart` returns shipping via `pricingService.getShippingFee`.
3. **Checkout:** `paymentService.startPayment` → `orderService.createOrder` in a MongoDB transaction: builds items+snapshots (price, purchaseCost, tax, currency, exchangeRate), resolves warehouse from address geography, computes totals via `pricingService.calculateTotals`, applies coupon, reserves stock (`InventoryReservation` + `StockMovement`), creates order + initial `PaymentTransaction`, updates coupon usage.
4. **Order:** `orderStatus` (pending→confirmed→processing→picking→packed→ready-for-dispatch→shipped→out-for-delivery→delivered, with failed-delivery/cancelled/returned/refunded side states) is independent of `paymentStatus` (pending/paid/failed/refund-pending/refunded/collected).
5. **Payment:** `POST /payment/init` creates gateway session; SSLCommerz `success/fail/cancel/ipn` callbacks validate server-side via `getGateway().validate()`; only server validation marks `paid`. `paymentStatus=paid` → orderStatus → processing. Auto-expire job cancels unpaid online orders after configurable minutes, releasing reservations idempotently.
6. **COD:** `paymentStatus` stays `pending` until courier settlement verified via `/cod-settlements/:id/verify`. `collectCodPayment` legacy endpoint refuses by design (B6).
7. **Shipment:** `POST /shipments`; status updates; delivery attempts; COD collection/settle; public `/track/:trackingNumber`. Delivery finalizes stock (`finalizeStock`: reserved → consumed) and records sale `FinancialTransaction`.
8. **Returns/Refunds:** Return requested → inspected → restock/write-off. Refund is separate: requested → approve L1/L2/final → process → complete (original exchange rate). Approved ≠ completed.

**Notable:** Order paymentStatus enum has no `unpaid` value; `releaseOrderReservation` temporarily sets `paymentStatus` to `pending` when passed `unpaid` (internal only). Product has no `company` field — not branch/company scoped at the model level.

---

## 6. Placeholder data, fake metrics, dead buttons, broken APIs

| Item | Location | Status | Detail |
|---|---|---|---|
| `npm run seed` | README.md | DEAD/MISSING | No `seed` script in package.json; no `seed/` folder (README references both) |
| Dashboard profit | `PROGRESS.md` S7-1/S7-2 | PARTIAL/INCONSISTENT | "Dashboard totals disagree with Orders/Finance; profit must use cost snapshots" |
| AdminNavbar "Settings" | `navbar.jsx:404` | PARTIAL | Route `/admin/settings` in menu, no Route in `App.jsx`, no `/settings` route in api.js (settings live under `/settings/*`) |
| Staff menu `/staff/reports` | `workspaceService.js` | PARTIAL | Menu item exists; no `/reports` route in api.js; frontend ResourceList generic |
| Staff menu `/staff/period-close`, `/staff/payments`, `/staff/visits`, `/staff/targets` | `workspaceService.js` | DEAD | Menu items with no backend routes |
| Storefront `/offers`, `/new-arrival`, `/stores`, `/system-builder` | `navbar.jsx` | DEAD | Links in header, no Routes in `App.jsx` |
| Compare page | `page/Compare` missing; route absent | DEAD | `compareController.compare` exists but no route registered in `App.jsx` |
| COD collection legacy | `orderService.collectCodPayment` | INTENTIONAL | Always refuses 409; cash only via verified courier settlement |
| Refund execution | `src/RefundService&controller/refundService.js` | PARTIALLY AUTOMATED | Request, approval, processing, completion, ledger recording, and Return linkage are implemented. External gateway/bank disbursement is not automatic and must be processed and verified before completion. |
| `.env` local values | `.env` | RISK | Real MongoDB password, Resend key, SSLCommerz creds present locally (not committed per .gitignore) |
| Coupon `usedBy` | ENTERPRISE doc | UNBOUNDED | Embedded array, unbounded (noted as area to extend) |

---

## 7. Duplicate models, inconsistent fields, missing indexes

| Issue | Location | Detail |
|---|---|---|
| Dual identity fields | `src/model/User.js` | Legacy `assignedDivision/District/Upazila/Warehouse` + Phase 1 `company/branch/department` + Phase 2 `roles[]` coexist. Migration bridge, not yet unified. |
| Duplicate spec fields | `src/model/Product.js` | `specs: Map` (quick overview) and `specifications: [{label,value}]` (specs tab) — intentional per README but duplicative. |
| Stock dual source | `cartService.js` | `Inventory` is source of truth; `Product.stock` derived fallback. `deriveProductStock()` recomputes from Inventory ledger. Inconsistency tolerated by design, not enforced. |
| Cart model | `src/model/Cart.js` | No `company`/`branch` scoping; cart is user-global. |
| Product company scope | `src/model/Product.js` | **Missing `company` field** — no company scoping/enforcement on products despite single-company model. |
| Warehouse missing company ref | `src/model/Warehouse.js` | Warehouse has no `company` reference (Branch has one). |
| Region hierarchy indexes | `model/Division/District/Upazila` | Not fully inspected; ENTERPRISE doc says unique indexes exist for names/parent links. |
| Idempotency | `Order.idempotencyKey` unique sparse; `InventoryReservation.referenceKey`; `FinancialTransaction.idempotencyKey` | Present on key financial/stock collections. |
| `Coupon.usedBy` | `src/model/Coupon.js` | Not inspected in full; ENTERPRISE doc flags unbounded embedded array. |
| Missing indexes (suspected, not verified against live DB) | — | Index changes require duplicate/data preflight against actual deployment (per ENTERPRISE doc §Target model definitions). No live index inspection performed in Phase 0 (read-only). |

---

## 8. Deployment configuration

| File | Content | Status |
|---|---|---|
| `DEPLOYMENT.md` | Full production guide: Node 18/20, MongoDB 6.0+ replica set (transactions), env vars, PM2/systemd, frontend build, security checklist, backup/restore, rollback | PRESENT & DETAILED |
| `.env.example` | Template with all required/optional variables | PRESENT (placeholder values) |
| `.env.production` | Production template copy | PRESENT |
| `.env` (local) | Real values incl. credentials | PRESENT locally; `.gitignore` covers it |
| `package.json` scripts | dev, start, create-admin, test | NO `seed`, `lint`, `typecheck`, `build` scripts despite README references |
| `fontend/vite/package.json` scripts | dev, build, lint (oxlint), preview | PRESENT |
| Test guard | `config.js` refuses `MONGO_URL` in test mode; requires `MONGO_URL_TEST` different host | PRESENT |
| Transaction topology | Not auto-checked at runtime (per ENTERPRISE doc: code does not check replica set; workflows fail with 503 on standalone) | GAP — fail-closed check recommended before enabling transactional writes |

Deployment notes: Backend listens on `PORT` (default 5000 in code; DEPLOYMENT.md says 4000). Frontend `VITE_API_BASE_URL` points to `http://localhost:4000/api/v1`. Reverse proxy/TLS termination recommended. SSLCommerz `SSLCZ_IS_LIVE` must be env-driven (never hardcoded — confirmed compliant).

---

## 9. Security problems (summary)

1. Local `.env` contains real secrets (MongoDB URI+password, Resend API key, SSLCommerz store credentials). Must never be committed; `.gitignore` already excludes `.env`.
2. No refresh token / rotation / revocation — access token valid 7 days.
3. `isStaffRequest` parses unverified JWT for rate-limit bucketing.
4. JWT secret weak-secret check fails closed only in production.
5. CORS permits all `sslcommerz.com` hosts.
6. `optionalAUTH` swallows verification errors silently.
7. No live index/duplicate preflight performed (Phase 0 is read-only) — required before adding unique indexes.

---

## 10. Missing business workflows (vs. ROLE_WORKFLOW_MAP design)

| Workflow | AS-IS | Gap |
|---|---|---|
| Employee onboarding (invite → accept → role grant) | Backend employee CRUD exists; invite/token email flow NOT implemented | Missing invitation token flow |
| Product publish (draft → pending → approved → published) | Approval workflow routes exist | PARTIAL — frontend PM/owner pages pending per PROGRESS.md S4 |
| Procurement PR → PO → GRN → Invoice | Routes + models exist | PARTIAL status machines per PROGRESS.md S3-1/S3-2 |
| Order fulfillment COD + prepaid | Implemented (COD separated from payment) | WORKING |
| COD courier settlement | Implemented | WORKING |
| Return + Refund (approved ≠ completed) | Implemented | Refund execution (gateway payout) NOT implemented |
| Inventory adjustment | Implemented | PARTIAL status machine |
| International order (country tax, FX snapshot) | Order currency/exchangeRate snapshot exists; product price single-currency; tax not derived from country config at checkout | PARTIAL — country tax + multi-currency product pricing missing |
| Campaign approval | Routes exist | PARTIAL |
| Stock transfer between warehouses | Implemented | PARTIAL status machine |

---

## 11. Files needing modification (grouped by Phase 1–10)

**Phase 1 — Company/branch/employee foundation**
- `src/model/Product.js` — add `company` ref (if multi-company scoping required); currently none
- `src/model/Warehouse.js` — add `company` ref
- `src/model/User.js` — unify legacy `assigned*` + `company/branch/department` + `roles[]`
- `src/midleware/Authorization/permissionMiddleware.js` — company scope enforcement
- `src/utils/employeeRegionAccess.js` — assignment-based scope (already present; extend to company)

**Phase 2 — Product catalog & pricing**
- `src/model/Product.js` — multi-currency pricing structure (single `price` today)
- `src/model/TaxConfiguration.js`, `src/model/CountryConfiguration.js` — wire country tax into checkout
- `src/PricingService&controller/pricingService.js` — country tax + FX in calculateTotals

**Phase 3 — Cart/checkout/order**
- `src/OrderService&controller/orderService.js` — company scoping on order reads
- `src/CartService&controller/cartService.js` — company/warehouse-scoped availability

**Phase 4 — Payments**
- `src/RefundService&controller/refundService.js` — external gateway refund disbursement integration (not implemented; manual verification is required)
- Refresh token mechanism (new files)

**Phase 5 — Shipments & returns**
- `src/Shipment.js` flows largely complete; refund payout missing

**Phase 6 — Inventory & procurement**
- Status machines partial (PROGRESS.md S3-1 to S3-5)

**Phase 7 — Dashboard & reports**
- `src/DashboardService&controller/dashboardController.js` — profit/cost-snapshot consistency (PROGRESS.md S7-1/S7-2)

**Phase 8 — Staff portal frontend**
- `fontend/vite/src/App.jsx` — add missing routes (`/admin/settings`, `/staff/reports`, etc.)
- `fontend/vite/src/componant/navbar.jsx` — remove/dead-link `/offers`, `/new-arrival`, `/stores`, `/system-builder`, `/compare`
- `fontend/vite/src/page/staff/` — role-specific pages beyond generic ResourceList/ResourceDetail

**Phase 9 — Security**
- `.env` handling (no commit — already gitignored)
- Refresh token / rotation
- `isStaffRequest` unverified JWT usage
- Fail-closed transaction topology check

**Phase 10 — Deployment & testing**
- `package.json` — add `seed`, `lint`, `typecheck` scripts
- Replica-set transaction fail-closed check
- Index preflight script (duplicate data check before unique indexes)

---

## 12. Safe migration strategy (read-only plan — not executed)

1. **Backup first:** `mongodump` of the target database before any migration.
2. **No data writes in Phase 0.** All schema changes are additive (new fields nullable, new collections) to avoid breaking reads.
3. **Backfill pattern:** migrate legacy `User.assignedDivision/District/Upazila/Warehouse` → `EmployeeAssignment` records; keep legacy fields as read-only bridge during transition.
4. **Unique indexes:** run duplicate-data preflight (e.g. duplicate `(product, warehouse)` inventory rows, duplicate `Coupon.usedBy`) BEFORE creating unique indexes.
5. **Transactions:** confirm MongoDB replica set/sharded topology before enabling transactional write workflows; fail closed (503 with clear message) if unavailable.
6. **Feature flags:** gate new company-scoped queries behind a config flag; default off.
7. **Rollback:** revert code + `mongorestore` from pre-deploy backup; verify `GET /`, login, and a sample order flow.

---

## 13. Recommended implementation sequence

1. Confirm MongoDB topology (replica set) and add runtime transaction fail-closed check.
2. Add `company` ref to Product/Warehouse; unify User identity fields (additive, nullable).
3. Wire country tax + multi-currency into PricingService; multi-currency product pricing.
4. Integrate and verify external gateway refund disbursement + refresh-token auth.
5. Complete role-specific staff frontend pages + missing routes.
6. Fix dashboard profit/cost-snapshot consistency.
7. Add lint/typecheck/seed scripts; index preflight script.
8. Load-test concurrent stock reservation/release; then production deploy per DEPLOYMENT.md.

---

## 14. STOP POINT

Phase 0 audit complete. No code has been changed. No database reads or writes were performed against live data (source inspection only). Awaiting approval before Phase 1.5.

---

## Appendix A — Phase 1 changes applied (post-audit)

The following Phase 1 implementation diverges from the Phase 0 "report only" baseline and is documented here for traceability. Full details: `PHASE_1_REPORT.md`.

**Models:** `Warehouse` + `company`/`branch` refs + indexes; `Product` + `company` ref + index; `Order` + `company` ref + index.

**System settings:** `src/utils/systemSettings.js` — typed `DEFAULT_SETTINGS` (18 keys: approvals, escalations, feature flags, order/shipping), `ensureDefaultSettings`, `getSettingValue`, `getSettingRequired`. Seeded on company creation. No hardcoded thresholds in logic.

**Pricing/tax:** `getApplicableTax` + `computeTax` in `pricingService.js`; tax resolved from `TaxConfiguration` (country/division/district), never hardcoded; order creation snapshots tax + currency/exchange/original/display per item and records `company`.

**Permissions:** settings routes enforce `settings.view` / `settings.manage` (was role-only). Warehouse `create/update` validate company/branch.

**Frontend:** `AdminResource.jsx` generic admin CRUD; routes + navbar entries for companies, branches, warehouses, departments, settings, currencies, taxes, countries, shipping zones, divisions, districts, upazilas.

**Migration:** `scripts/migrate-phase1.js` — `runMigration` / `rollbackMigration`, data-preserving and reversible.

**Tests:** `test/phase1-foundation.test.js` — schema tests pass; integration tests require a live `MONGO_URL_TEST` replica set (not available in this environment).

**Docs:** `docs/SYSTEM_SETTINGS_REFERENCE.md` (new); `ROLE_WORKFLOW_MAP.md` (Branch Onboarding + Warehouse Setup workflows, updated gaps); `ROLE_RESPONSIBILITY_MATRIX.md` (Change Log).