# ROLE_RESPONSIBILITY_MATRIX.md

**Version:** v1.0 (FINAL)
**Status:** Single Source of Truth — Role & Permission Matrix
**Business Model:** Single-Company Multi-Branch ERP + E-commerce (NOT marketplace)
**Buyer resale rule:** ALL thresholds are config keys; NO hardcoded numbers in logic
**Last Updated:** 2026-11-16

---

## 0. AS-IS Snapshot (Phase 0 audit)

> Source: backend source inspection only. No database reads/writes performed.

### 0.1 Role inventory (as implemented)

Legacy uppercase underscore spellings (for example, `OPERATIONS_MANAGER`) are
normalized to their canonical kebab-case role at runtime. Existing records do
not need to be rewritten for workspace menus and permissions to resolve.

| Role | Type | Scope | Backend middleware | Staff menu |
|---|---|---|---|---|
| `user` | Customer | Storefront only | `isCustomer` | No staff access (403) |
| `admin` | Super Admin | Global, all companies/branches | `isAdmin`, bypasses all scopes | Full menu (34 items) |
| `manager` | Employee | Company-wide | `roleIn("manager")` | Manager menu subset |
| `sr` | Sales Representative | Regional | `roleIn("sr")` | SR menu |
| `marketing` | Employee | Regional | `roleIn("marketing")` | — |
| `business-owner` | Owner | Read-all, approvals above limits | `roleIn("business-owner")` | Owner menu |
| `branch-manager` | Employee | Own branch | `roleIn("branch-manager")` | Branch-manager menu |
| `operations-manager` | Employee | Own branch | `roleIn("operations-manager")` | Ops menu |
| `product-manager` | Employee | Catalog | `roleIn("product-manager")` | PM menu |
| `procurement-manager` | Employee | Procurement | `roleIn("procurement-manager")` | Procurement menu |
| `warehouse-manager` | Employee | Warehouse | `roleIn("warehouse-manager")` | WM menu |
| `warehouse-operator` | Employee | Warehouse tasks | `roleIn("warehouse-operator")` | Operator menu |
| `sales-representative` | Employee | Regional customers/orders | `roleIn("sales-representative")` | SR menu |
| `marketing-manager` | Employee | Marketing | `roleIn("marketing-manager")` | Marketing menu |
| `accountant` | Employee | Finance | `roleIn("accountant")` | Accountant menu |
| `customer-support-agent` | Employee | Support | `roleIn("customer-support-agent")` | Support menu |
| `delivery-coordinator` | Employee | Deliveries | `roleIn("delivery-coordinator")` | Delivery menu |

### 0.2 Permission matrix (as implemented)

Default matrix in `src/midleware/Authorization/permissionMiddleware.js` (`MATRIX_ROLE_PERMISSION_MAP`) — the 32 matrix permission codes from Section 2. No hardcoded admin bypass: SUPER_ADMIN must have all permissions explicitly in `MATRIX_ROLE_PERMISSION_MAP` and every action goes through the same `requirePermission` flow. No legacy permission union — only matrix codes are checked. New middleware added: `requireBranchScope`, `requireWarehouseScope`, `requireRegionScope`, `requireEmployeeStatus`. AUTH rejects suspended/deactivated employees. Granular roles (`GranularRole` + `Permission`) still override/extend via `requirePermission`.

### 0.3 Identity model (as implemented)

`src/model/User.js` combines customer and employee identity:
- `role` enum (single primary role)
- `roles[]` multi-role array (Phase 2, not yet wired to all authorization)
- `company`, `branch`, `department` refs (Phase 1 fields present)
- `assignedDivision`, `assignedDistrict`, `assignedUpazila`, `assignedWarehouse` legacy regional refs (migration bridge)
- `employeeId` (sparse unique)

### 0.4 Regional access (as implemented)

`EmployeeAssignment` model (effective-dated: `activeFrom`/`activeTo`/`isActive`) is the source of truth for employee regional scope. For backward compatibility, a user with no assignment history derives scope from the legacy User branch/region/warehouse fields; once assignment history exists, only active assignments grant access. Legacy singular `assigned*` fields on User are a migration bridge. `assertRegionalScope` and `assertWarehouseAccess` resolve requested warehouse/geography IDs against active assignments. Admin bypasses. `regionalAccess` middleware is attached to only a subset of routes; several list/mutation handlers apply partial regional filters internally.

### 0.5 Staff workspace menu (as implemented)

`src/EmployeeService&controller/workspaceService.js` `MENU_BY_ROLE` defines the default sidebar menu per primary role, filtered by `ROLE_PERMISSION_MAP` permissions. Frontend renders ONLY from `GET /api/v1/me/workspace`. Admin menu has 34 items; role-specific menus range from ~4 (warehouse-operator) to ~34 (admin). Several menu items (`/staff/reports`, `/staff/period-close`, `/staff/payments`, `/staff/visits`, `/staff/targets`) have no dedicated backend route.

### 0.6 Known deviations from target matrix (fixed in v1.0 FINAL)

- `refund.approve` was shown as ❌ for BRANCH_MANAGER while also used as L1 approver in chains — RESOLVED: now ⚠️ `config.approval.refund.L1_MAX`.
- `product.approve` was ambiguously "own branch" — RESOLVED: COMPANY-WIDE gate (no branch scoping).
- `WAREHOUSE_MANAGER` scope was branch-based — RESOLVED: own warehouse(s), NOT own branch.
- Missing permissions added: `inventory.transfer`, `order.cancel`, `product.archive`, `payment.refund`, `campaign.*`, `shipment.*`, `ticket.*`, `audit.view`, `settings.manage`.

---

## 1. Roles Overview

Codebase role names (in `src/model/User.js` `role` enum) are shown in parentheses.

| # | Documentation Role | Codebase Role | Reports To | Scope | Description |
|---|---|---|---|---|---|
| 1 | SUPER_ADMIN | `admin` | — | Global (all companies) | Platform super admin; full access; configures companies |
| 2 | BUSINESS_OWNER | `business-owner` | SUPER_ADMIN | Company-wide | Company owner; read-all; approves above L2 limits |
| 3 | BRANCH_MANAGER | `branch-manager` | BUSINESS_OWNER | Own branch | Branch operations manager; approves up to L1 limits |
| 4 | OPERATIONS_MANAGER | `operations-manager` | BRANCH_MANAGER | Own branch | Branch operations management under the Branch Manager |
| 5 | PRODUCT_MANAGER | `product-manager` | BUSINESS_OWNER | Company-wide (catalog) | Catalog manager; creates/edits/publishes products |
| 6 | PROCUREMENT_MANAGER | `procurement-manager` | BUSINESS_OWNER | Company-wide | Procurement; PR/PO/GRN/supplier invoices |
| 7 | WAREHOUSE_MANAGER | `warehouse-manager` | BRANCH_MANAGER | Own warehouse(s) | Warehouse in-charge; stock receive/adjust/transfer |
| 8 | WAREHOUSE_OPERATOR | `warehouse-operator` | WAREHOUSE_MANAGER | Own warehouse(s) | Warehouse floor staff; pick/pack/receive |
| 9 | SALES_REPRESENTATIVE | `sales-representative` | BRANCH_MANAGER | Regional customers/orders | Field sales; creates orders in region |
| 10 | MARKETING_MANAGER | `marketing-manager` | BUSINESS_OWNER | Company-wide | Campaigns/coupons creation |
| 11 | ACCOUNTANT | `accountant` | BUSINESS_OWNER | Company-wide (finance) | Finance; refund processing; settlements; journal entries |
| 12 | CUSTOMER_SUPPORT_AGENT | `customer-support-agent` | OPERATIONS_MANAGER | Regional tickets/orders | Support tickets; refund requests; order help |
| 13 | DELIVERY_COORDINATOR | `delivery-coordinator` | OPERATIONS_MANAGER | Regional deliveries | Assigns/tracks shipments; COD collection handoff |

**Customers** use role `user` (storefront only) and are not staff roles.

---

## 2. Permission Matrix

**Legend:** `✅` full | `👁` view only | `⚠️` conditional (config key) | `❌` none  
**Rule:** Every `⚠️` cell shows a config key, never a numeric value.  
**Buyer resale rule:** No hardcoded thresholds anywhere; all values live in `SystemSetting`.

| Permission | SUPER_ADMIN | BUSINESS_OWNER | BRANCH_MANAGER | OPERATIONS_MANAGER | PRODUCT_MANAGER | PROCUREMENT_MANAGER | WAREHOUSE_MANAGER | WAREHOUSE_OPERATOR | SALES_REPRESENTATIVE | MARKETING_MANAGER | ACCOUNTANT | CUSTOMER_SUPPORT_AGENT | DELIVERY_COORDINATOR | Conditions & Config Key |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| product.create | ✅ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | — |
| product.approve | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | Company-wide gate; no branch scoping |
| product.publish | ✅ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | Only after product.approve |
| product.archive | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | BUSINESS_OWNER only (Q4); SA bypasses in code |
| purchase.create | ✅ | ❌ | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | — |
| purchase.approve | ✅ | ⚠️ | ⚠️ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | Branch: ≤ config.approval.purchase.L1_MAX; Owner: > L1_MAX (final, Q6) |
| purchase.send | ✅ | ❌ | ❌ | ✅ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | After approval |
| inventory.receive | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | Own warehouse only |
| inventory.adjust | ✅ | ⚠️ | ⚠️ | ❌ | ❌ | ❌ | ⚠️ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | WH: ≤ config.approval.stock.L1_PERCENT; BM: L1–L2_PERCENT; Owner: > L2_PERCENT |
| inventory.transfer | ✅ | ❌ | ❌ | ❌ | ❌ | 👁 | ✅ | 👁 | ❌ | ❌ | ❌ | ❌ | ❌ | Approved single-level by BRANCH_MANAGER (source) (Q9); WH full; operator view own warehouse |
| order.view | ✅ | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | Scope per role |
| order.process | ✅ | ❌ | ✅ | ✅ | ❌ | ❌ | ✅ | ✅ | ✅ | ❌ | ❌ | ✅ | ❌ | Scope per role |
| order.cancel | ✅ | ❌ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | BM (own branch) / OM / OWNER approve → SYSTEM releases stock (Q2, Q7) |
| payment.verify | ✅ | 👁 | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | — |
| payment.refund | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | Executes refund after approval (ACCOUNTANT covers treasury, Q10) |
| refund.request | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | Support/customer initiates |
| refund.approve | ✅ | ⚠️ | ⚠️ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ⚠️ | ❌ | ❌ | BM: ≤ config.approval.refund.L1_MAX; ACCT: L1_MAX–L2_MAX; Owner: > L2_MAX (final, Q1) |
| refund.complete | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | Separate from approve; ACCOUNTANT executes payout |
| finance.view | ✅ | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | ❌ | ❌ | 👁 | ✅ | ❌ | ❌ | Scope per role |
| finance.manage | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | — |
| employee.manage | ✅ | 👁 | 👁 | 👁 | ❌ | ❌ | 👁 | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | Scope per branch/warehouse |
| employee.invite | ✅ | ✅ | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | BM (own branch) / OM / OWNER (Q3); SA bypasses |
| campaign.create | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | — |
| campaign.approve | ✅ | ⚠️ | ⚠️ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | Branch: ≤ config.approval.campaign.L1_DISCOUNT; Owner: > L1_DISCOUNT (final, Q5) |
| shipment.assign | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | Scope per region/warehouse |
| shipment.track | ✅ | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | ✅ | — |
| ticket.view | ✅ | 👁 | 👁 | 👁 | ❌ | ❌ | 👁 | ❌ | 👁 | 👁 | 👁 | ✅ | 👁 | Scope per region/personal |
| ticket.assign | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | Scope per region |
| ticket.close | ✅ | ❌ | ❌ | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ✅ | ❌ | Scope per region |
| reports.view | ✅ | 👁 | 👁 | 👁 | 👁 | 👁 | 👁 | ❌ | 👁 | 👁 | ✅ | 👁 | 👁 | Scope per role |
| audit.view | ✅ | 👁 | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | 👁 | ❌ | ❌ | — |
| settings.manage | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | SUPER_ADMIN only; settings.view for owners/managers |

---

## 3. Data Scope Rules

| Rule | SUPER_ADMIN | BUSINESS_OWNER | BRANCH_MANAGER | OPERATIONS_MANAGER | PRODUCT_MANAGER | PROCUREMENT_MANAGER | WAREHOUSE_MANAGER | WAREHOUSE_OPERATOR | SALES_REPRESENTATIVE | MARKETING_MANAGER | ACCOUNTANT | CUSTOMER_SUPPORT_AGENT | DELIVERY_COORDINATOR |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| Branch data | All | Company-wide | Own branch only | Own branch only | Company-wide | Company-wide | Own warehouse's branch | Own warehouse's branch | Assigned region(s) | Company-wide | Company-wide | Assigned region(s) | Assigned region(s) |
| Warehouse data | All | Company-wide | Own branch's warehouses | Own branch's warehouses | Company-wide | Company-wide | Own warehouse(s) only | Own warehouse(s) only | — | Company-wide | Company-wide | — | Assigned region(s) |
| Region (geo) | All | All | Assigned | Own branch | — | — | Own warehouse's geo | Own warehouse's geo | Assigned | — | — | Assigned | Assigned |
| Financial data | All | Company-wide | Own branch | Own branch | Company-wide | Company-wide | Own warehouse | — | — | Company-wide | Company-wide | — | — |
| Personal data (own) | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ | ✅ |

**Scope enforcement:** All scoping is applied in the database query (`employeeWarehouseFilter`, `assertRegionalScope`, `assertWarehouseAccess`) and object-level service checks — never trusted from client-supplied IDs. `WAREHOUSE_MANAGER` scope is limited to own warehouse(s), NOT own branch (product catalog remains company-wide and is NOT branch-scoped).

**Hierarchy reconciliation:** `BUSINESS_OWNER` reports to `SUPER_ADMIN`; `BRANCH_MANAGER` reports to `BUSINESS_OWNER` and remains assigned to a branch; `OPERATIONS_MANAGER` works under `BRANCH_MANAGER` and is branch-scoped. This hierarchy is authoritative and should not be inferred from legacy regional assignments.

---

## 4. Approval Chains (CONFIG KEYS ONLY)

All thresholds reference `SystemSetting` config keys. Defaults below are DOCUMENTATION ONLY — real values live in `SystemSetting` and can be changed by SUPER_ADMIN via `/api/v1/settings`.

| Chain | L1 Approver | L1 Limit | L2 Approver | L2 Limit | Above L2 |
|---|---|---|---|---|---|
| Purchase (PR/PO) | BRANCH_MANAGER | `config.approval.purchase.L1_MAX` | BUSINESS_OWNER | `config.approval.purchase.L2_MAX` | SUPER_ADMIN |
| Refund | BRANCH_MANAGER | `config.approval.refund.L1_MAX` | ACCOUNTANT | `config.approval.refund.L2_MAX` | BUSINESS_OWNER / SUPER_ADMIN |
| Stock adjustment | WAREHOUSE_MANAGER | `config.approval.stock.L1_PERCENT` | BRANCH_MANAGER | `config.approval.stock.L2_PERCENT` | BUSINESS_OWNER / SUPER_ADMIN |
| Campaign discount | BRANCH_MANAGER | `config.approval.campaign.L1_DISCOUNT` | BUSINESS_OWNER | — | SUPER_ADMIN |
| Expense | BRANCH_MANAGER | `config.approval.expense.L1_MAX` | ACCOUNTANT | `config.approval.expense.L2_MAX` | BUSINESS_OWNER / SUPER_ADMIN |

**Escalation windows (config keys):** `config.escalation.purchase.HOURS`, `config.escalation.refund.HOURS`, `config.escalation.stock.HOURS`, `config.escalation.campaign.HOURS`. Pending items escalate to the next approver after the configured hours.

**Defaults table (DOCUMENTATION ONLY — real values live in SystemSettings):**

| Config Key | Default | Type |
|---|---|---|
| `approval.purchase.L1_MAX` | 100000 | number (base currency) |
| `approval.purchase.L2_MAX` | 500000 | number (base currency) |
| `approval.refund.L1_MAX` | 50000 | number (base currency) |
| `approval.refund.L2_MAX` | 200000 | number (base currency) |
| `approval.stock.L1_PERCENT` | 10 | number (percent) |
| `approval.stock.L2_PERCENT` | 25 | number (percent) |
| `approval.campaign.L1_DISCOUNT` | 20 | number (percent) |
| `approval.expense.L1_MAX` | 25000 | number (base currency) |
| `approval.expense.L2_MAX` | 100000 | number (base currency) |
| `escalation.purchase.HOURS` | 24 | number (hours) |
| `escalation.refund.HOURS` | 24 | number (hours) |
| `escalation.stock.HOURS` | 24 | number (hours) |
| `escalation.campaign.HOURS` | 24 | number (hours) |

---

## 5. Sensitive Operations (Dual Control — minimum two distinct roles)

| # | Operation | Role 1 (Initiates/Prepares) | Role 2 (Approves/Executes) | Separation Principle |
|---|---|---|---|---|
| 1 | Product approval & publish | PRODUCT_MANAGER (creates/submits) | BUSINESS_OWNER (approves company-wide) | Creator ≠ approver |
| 2 | Purchase order above L1 | PROCUREMENT_MANAGER (creates PR/PO) | BRANCH_MANAGER / BUSINESS_OWNER (approve) | Creator ≠ approver |
| 3 | Refund approval & completion | CUSTOMER_SUPPORT_AGENT (requests) | BRANCH_MANAGER/ACCOUNTANT/BUSINESS_OWNER (approve) → ACCOUNTANT (completes/pays) | Approver ≠ executor |
| 4 | COD cash collection | DELIVERY_COORDINATOR (assigns delivery) | ACCOUNTANT (verifies settlement via CodSettlement) | Collector ≠ reconciler |
| 5 | Stock adjustment above L1% | WAREHOUSE_OPERATOR/WAREHOUSE_MANAGER (adjusts) | BRANCH_MANAGER / BUSINESS_OWNER (approves > L1%) | Adjuster ≠ approver |
| 6 | Journal entry post | ACCOUNTANT (creates draft) | BUSINESS_OWNER / SUPER_ADMIN (posts) | Creator ≠ poster |
| 7 | Supplier payment | PROCUREMENT_MANAGER (creates invoice) | ACCOUNTANT (pays) | Creator ≠ payer |
| 8 | Employee invite | BRANCH_MANAGER (requests) | SUPER_ADMIN (invites/creates account) | Requester ≠ creator |

---

## 6. Change Log

| Version | Date | Author | Change |
|---|---|---|---|
| 1.0 | 2026-11-16 | Phase 1.5 | FINAL matrix. Fixed contradictions: `refund.approve` BRANCH_MANAGER ❌→⚠️ `config.approval.refund.L1_MAX`; `product.approve` made COMPANY-WIDE; `WAREHOUSE_MANAGER` scope = own warehouse(s) not branch. Added missing permissions: `inventory.transfer`, `order.cancel`, `product.archive`, `payment.refund`, `campaign.*`, `shipment.*`, `ticket.*`, `audit.view`, `settings.manage`. All thresholds use config keys only. |
| 1.1 | 2026-11-16 | Phase 2 | Applied Q1–Q10 sign-off (frozen business decisions): `refund.approve` final approver = BUSINESS_OWNER (> L2_MAX); `order.cancel` = BRANCH_MANAGER (own branch) / OPERATIONS_MANAGER / OWNER → SYSTEM releases stock; `employee.invite` = BRANCH_MANAGER (own branch) / OPERATIONS_MANAGER / OWNER; `product.archive` = BUSINESS_OWNER only; campaign final approver = BUSINESS_OWNER (> L1_DISCOUNT); purchase final approver = BUSINESS_OWNER (> L1_MAX); stock transfer single-level = BRANCH_MANAGER (source); exchange rate change = ACCOUNTANT proposes + BUSINESS_OWNER approves; treasury role NOT created (ACCOUNTANT covers). All 13 roles implemented exactly per matrix; no hardcoded thresholds. |

---

## 7. Open Questions (do NOT guess — flag here)

| # | Question | Impact |
|---|---|---|
| 1 | Does BUSINESS_OWNER approve refunds above L2_MAX, or only SUPER_ADMIN? | Refund chain final approver |
| 2 | Can CUSTOMER_SUPPORT_AGENT cancel orders directly, or only request cancel via refund chain? | order.cancel scope |
| 3 | Is `employee.invite` restricted to SUPER_ADMIN, or can BRANCH_MANAGER invite within branch? | employee.invite scope |
| 4 | Does PRODUCT_MANAGER have `product.archive`, or only SUPER_ADMIN? | product.archive scope |
| 5 | Are campaign approvals above L1_DISCOUNT routed to BUSINESS_OWNER or SUPER_ADMIN? | campaign chain final approver |
