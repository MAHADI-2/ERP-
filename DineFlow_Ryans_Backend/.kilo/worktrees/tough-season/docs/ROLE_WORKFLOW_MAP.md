# ROLE_WORKFLOW_MAP.md

**Version:** v1.0 (FINAL)
**Status:** Single Source of Truth for Workflows
**Business Model:** Single-Company Multi-Branch ERP + E-commerce (NOT marketplace)
**Buyer resale rule:** ALL thresholds are config keys; NO hardcoded numbers
**Last Updated:** 2026-11-16

---

## 0. AS-IS Workflows (Phase 0 audit)

> Source: backend source inspection only. No database reads/writes performed. These describe what exists today; Sections 1–10 define the final contracted behavior.

| # | Workflow | AS-IS Status | Existing Files | Gap vs. Final |
|---|----------|--------------|----------------|---------------|
| 1 | Customer registration + OTP login | WORKING | `src/userService&controller/authController.js`, Resend/Twilio | None |
| 2 | Product browse + search | WORKING | `productController`, `Category` | None |
| 3 | Add to cart | WORKING | `src/CartService&controller/cartService.js` (Inventory-backed) | No company scoping on cart |
| 4 | Checkout (COD / SSLCommerz) | WORKING | `orderService.createOrder` (transaction), `paymentService.startPayment` | Country tax + FX snapshot not fully wired |
| 5 | Online payment callback | WORKING | `paymentService` (SSLCommerz validate) | None |
| 6 | Auto-expire unpaid orders | WORKING | `paymentService.startAutoExpireJob` | None |
| 7 | Order status lifecycle | WORKING | `orderService.updateStatus` (ORDER_TRANSITIONS) | Status machine partial |
| 8 | COD delivery + collection | WORKING | `orderService.collectCodPaymentInternal` (refuses by design), `CodSettlement` | Legacy endpoint refuses; settlement via courier |
| 9 | COD courier settlement | WORKING | `codSettlementController` | None |
| 10 | Shipment + tracking | WORKING | `shipmentController`, `/track/:trackingNumber` | None |
| 11 | Return request | WORKING | `returnController` | None |
| 12 | Refund (requested→approved→completed) | WORKING | `refundController` | Completion writes an idempotent financial transaction and links it to the Return. External gateway/bank payout is manual and must be verified before completion. |
| 13 | Inventory mutation | WORKING | `inventoryController` (idempotency) | Status machine partial |
| 14 | Procurement PR → PO → GRN → Invoice | PARTIAL | Routes + models exist | Approval thresholds not config-driven |
| 15 | Product approval/publish | WORKING | `productController` (submit/approve/publish) | Frontend PM pages pending |
| 16 | Employee regional assignment | WORKING | `employeeController`, `EmployeeAssignment` | Legacy `assigned*` fields coexist |
| 17 | Granular roles & permissions | WORKING | `permissionController`, `ROLE_PERMISSION_MAP` | `requireCompanyScope` rarely attached |
| 18 | Dashboard (admin/staff) | WORKING | `dashboardController`, `AdminDashboard.jsx`, `StaffDashboard.jsx` | Profit/cost-snapshot consistency TODO |
| 19 | Finance reports | WORKING | `financeController` | Dashboard vs Finance not reconciled |
| 20 | Campaigns / coupons | WORKING | `campaignController`, `couponController` | Approval thresholds not fully config-driven |
| 21 | Warranty claims | WORKING | `warrantyController` | None |
| 22 | Support tickets | WORKING | `supportTicketController` | None |
| 23 | Directives / Notifications | WORKING | `directiveController`, `notificationController` | Read receipts pending |
| 24 | SMS | WORKING (optional provider) | `smsController` | Provider not configured |
| 25 | Expenses | WORKING | `expenseController` | ExpenseCategory master not separate |
| 26 | Company / branch / warehouse / currency / tax / country / settings | WORKING | `companyController` (all CRUD) | Tax/country not wired into checkout calculation |
| 27 | Supplier catalog / invoices / payments | WORKING | `supplierProductCatalogController`, `supplierInvoiceController`, `supplierPaymentController` | None |
| 28 | Purchase order PDF | WORKING | `poPdfController` | None |
| 29 | Product CSV import/export | WORKING | `productCsvController` | None |
| 30 | Stock valuation | WORKING | `stockValuationController` | None |
| 31 | BI analytics | WORKING | `biController` | None |
| 32 | Wishlist / Compare | PARTIAL | Wishlist WORKING; Compare route missing | Compare dead link |
| 33 | PC Builder / CC Builder | WORKING | `pcBuilderController`, `ccBuilderController` | None |

**Workflows NOT implemented:** Employee invitation/onboarding token flow; Refund execution (gateway payout); Multi-currency product catalog pricing (single base currency); Product company scoping (added in Phase 1, backfilled by migration).

---

## 1. Employee Onboarding

**Trigger:** BRANCH_MANAGER requests a new employee account for a branch/warehouse.

**Steps:**

| Step | Role | Action | State | Audit |
|---|---|---|---|---|
| 1 | BRANCH_MANAGER | Submit employee invite request (name, email, role, branch, warehouse) | employee: invited (pending) | log `employee.invite.request` |
| 2 | SUPER_ADMIN | Review invite; create User account + EmployeeAssignment (effective-dated) | employee: active (assigned) | log `employee.invite.create` |
| 3 | SYSTEM | Seed role-based default permissions from `ROLE_PERMISSION_MAP` | permissions: assigned | log `permission.seed` |
| 4 | SYSTEM | Notify employee via email (Resend) with login/OTP instructions | notification: sent | log `notification.send` |

**Handoffs:** BRANCH_MANAGER → SUPER_ADMIN (step 1→2); SUPER_ADMIN → employee (step 3→4).

**Approval Gates:** `employee.invite` permission (SUPER_ADMIN only per matrix). BRANCH_MANAGER can request but not create.

**Escalation:** Invite pending > `config.escalation.purchase.HOURS` → escalate to BUSINESS_OWNER (config-driven).

**Failure Cases:** Duplicate email → 409; role not in the 13 → 400; branch/warehouse not active → 400; branch ≠ warehouse's branch → 400.

**Business Rule:** Employee regional scope comes ONLY from active `EmployeeAssignment` records (legacy `assigned*` fields are a migration bridge, not authority). `WAREHOUSE_MANAGER` scoped to own warehouse(s), not branch.

---

## 2. Product Publish

**Trigger:** PRODUCT_MANAGER creates or updates a product (company-wide catalog).

**Steps:**

| Step | Role | Action | State | Audit | Code |
|---|---|---|---|---|---|
| 1 | PRODUCT_MANAGER | Create/edit product (name, SKU, brand, category, price, specs, variants) | product: draft | log `product.create` | `POST /api/v1/products` (`product.create`) |
| 2 | PRODUCT_MANAGER | Submit for approval | product: pending-approval | log `product.submit-approval` | `POST /api/v1/products/:id/submit-for-approval` (`product.approve`) |
| 3 | BUSINESS_OWNER / SUPER_ADMIN | Approve (company-wide gate — NOT branch-scoped) | product: approved | log `product.approve` | `POST /api/v1/products/:id/approve` (`product.approve`) |
| 4 | PRODUCT_MANAGER | Publish | product: published (live in catalog) | log `product.publish` | `POST /api/v1/products/:id/publish` (`product.publish`) |
| 5 | SUPER_ADMIN | Archive obsolete product | product: archived | log `product.archive` | `POST /api/v1/products/:id/archive` (`product.archive`) |

**State Machine:** `draft` → `pending-approval` → `approved` → `published` → `archived` (with `rejected` and `suspended` side states).

**Handoffs:** PRODUCT_MANAGER → BUSINESS_OWNER/SUPER_ADMIN (step 2→3); BUSINESS_OWNER/SUPER_ADMIN → PRODUCT_MANAGER (step 3→4).

**Approval Gates:** `product.approve` = BUSINESS_OWNER / SUPER_ADMIN (company-wide, no branch scoping). `product.publish` = PRODUCT_MANAGER after approval. `product.archive` = BUSINESS_OWNER only.

**Escalation:** Pending approval > `config.escalation.purchase.HOURS` → notify BUSINESS_OWNER.

**Failure Cases:** Duplicate SKU → 409; invalid price → 400; invalid brand/category ref → 400; publish without approval → 403; `product.create` without permission → 403.

**Business Rule:** Products are COMPANY-WIDE, NOT branch-scoped. `product.approve` is a company-wide gate (no branch limitation). No hardcoded price/tax. Pricing resolved via `PricingService.resolveSellingPrice()` reading config keys only.

---

## 3. Procurement (PR → PO → GRN → Supplier Invoice)

**Trigger:** PROCUREMENT_MANAGER or BRANCH_MANAGER identifies a restocking need.

**Steps:**

| Step | Role | Action | State | Audit | Code |
|---|---|---|---|---|---|
| 1 | PROCUREMENT_MANAGER / BRANCH_MANAGER | Create Purchase Request (items, quantities, warehouse, supplier) | PR: draft | log `purchase.create` | `POST /api/v1/purchase-requests` (`purchase.create`) |
| 2 | PROCUREMENT_MANAGER / BRANCH_MANAGER | Submit PR for approval | PR: pending-approval | log `purchase.submit` | `POST /api/v1/purchase-requests/:id/submit` (`purchase.create`) |
| 3 | BRANCH_MANAGER | Approve if ≤ `config.approval.purchase.L1_MAX` | PR: approved | log `purchase.approve` | `POST /api/v1/purchase-requests/:id/approve` (`purchase.approve`) |
| 4 | BUSINESS_OWNER | Approve if > `config.approval.purchase.L1_MAX` | PR: approved | log `purchase.approve` | `POST /api/v1/purchase-requests/:id/approve` (`purchase.approve`) |
| 5 | PROCUREMENT_MANAGER / BRANCH_MANAGER | Create PO from approved PR | PO: draft | log `purchase.create` | `POST /api/v1/purchase-orders` (`purchase.create`) |
| 6 | PROCUREMENT_MANAGER / BRANCH_MANAGER | Submit PO for approval | PO: pending-approval | log `purchase.submit` | `POST /api/v1/purchase-orders/:id/submit` (`purchase.create`) |
| 7 | BRANCH_MANAGER / BUSINESS_OWNER | Approve PO (threshold-gated) | PO: approved | log `purchase.approve` | `POST /api/v1/purchase-orders/:id/approve` (`purchase.approve`) |
| 8 | PROCUREMENT_MANAGER | Send PO to supplier | PO: sent-to-supplier | log `purchase.send` | `POST /api/v1/purchase-orders/:id/send` (`purchase.send`) |
| 9 | WAREHOUSE_MANAGER / WAREHOUSE_OPERATOR | Receive goods (partial/full) against PO | PO: partially-received / fully-received | log `purchase.receive` | `POST /api/v1/purchase-orders/:id/receive` (`purchase.create`) |
| 10 | PROCUREMENT_MANAGER | Match supplier invoice to PO | Invoice: sent | log `supplier.invoice` | `POST /api/v1/supplier-invoices` |
| 11 | ACCOUNTANT | Pay supplier invoice | Invoice: paid | log `supplier.payment` | `POST /api/v1/suppliers/:id/payments` |

**Handoffs:** Requester → Branch Manager → Owner → Procurement → Warehouse → Procurement → Accountant.

**Approval Gates:**
- `purchase.approve`: BRANCH_MANAGER ≤ `config.approval.purchase.L1_MAX`; BUSINESS_OWNER > `config.approval.purchase.L1_MAX` (Q6: BUSINESS_OWNER is final approver)
- `purchase.create`: PROCUREMENT_MANAGER, BRANCH_MANAGER, OWNER
- `purchase.send`: PROCUREMENT_MANAGER
- Idempotency key on PO creation prevents duplicates (409 on repeat)

**Escalation:** Pending approval > `config.escalation.purchase.HOURS` → next approver.

**Failure Cases:** PR not approved → 400 (PO creation); PO total > L1_MAX by non-owner → 403; receive qty > ordered qty → 400; warehouse not assigned → 403; duplicate idempotency key → 409.

**Business Rule:** No vendor/seller marketplace concepts; supplier is procurement-only. PO does NOT directly increase stock (GRN in Phase 5 handles stock). All approval thresholds are config keys.

---

## 4. Goods Receiving (GRN)

**Trigger:** WAREHOUSE_MANAGER/WAREHOUSE_OPERATOR receives goods against an approved Purchase Order.

**Steps:**

| Step | Role | Action | State | Audit | Code |
|---|---|---|---|---|---|
| 1 | WAREHOUSE_MANAGER / WAREHOUSE_OPERATOR | Create GRN against approved PO (items, quantities, warehouse) | GRN: draft | log `inventory.receive` | `POST /api/v1/grns` (`inventory.receive`) |
| 2 | SYSTEM | Validate PO is approved, validate received qty ≤ ordered qty | GRN: validated | log `grn.validate` | Internal validation |
| 3 | WAREHOUSE_MANAGER / WAREHOUSE_OPERATOR | Quality inspection (pass/failed/pending) | GRN: pending-quality-inspection | log `grn.inspect` | `PATCH /api/v1/grns/:id/quality-inspection` (`inventory.receive`) |
| 4 | SYSTEM | Update PO received quantities; transition PO status (partial/full) | PO: partially-received/fully-received | log `purchase.receive` | Internal update |
| 5 | SYSTEM | Update Inventory: add accepted qty to physicalStock, add damaged qty to damagedStock | stock: increased | log `inventory.receive` | Internal `StockMovement` |
| 6 | SYSTEM | Record StockMovement for each item (accepted/damaged/rejected) | movement: recorded | log `inventory.receive` | Internal `StockMovement` |

**Handoffs:** Warehouse Operator/Manager → SYSTEM → Inventory → PO Status.

**Approval Gates:** `inventory.receive` permission (WAREHOUSE_MANAGER, WAREHOUSE_OPERATOR). PO must be approved before GRN creation.

**Escalation:** None automatic; quality inspection pending items escalate per `config.escalation.stock.HOURS`.

**Failure Cases:** PO not approved → 400; receive qty > ordered qty → 400; warehouse not assigned → 403; duplicate idempotency key → 409; product not on PO → 400.

**Business Rule:** Only ACCEPTED quantity increases sellable stock. Damaged/rejected tracked separately. Idempotency key per PO line prevents duplicate receiving. All stock changes recorded in `StockMovement`.

---

## 5. Order Fulfillment (COD + prepaid) + Cancel sub-flow

**Trigger:** CUSTOMER places order via storefront; or SALES_REPRESENTATIVE creates order for a customer.

**Steps:**

| Step | Role | Action | State | Audit |
|---|---|---|---|---|
| 1 | CUSTOMER / SALES_REPRESENTATIVE | Place order (items, address, payment method COD/online) | order: pending; paymentStatus: pending | log `order.create` |
| 2 | SYSTEM | Resolve fulfillment warehouse from address geography; build item snapshots (price, purchaseCost, tax, currency, exchangeRate, originalPrice, displayPrice) | order: pending | log `order.resolve` |
| 3 | SYSTEM | Reserve stock in warehouse (`InventoryReservation` + `StockMovement`, idempotent) | stock: reserved | log `inventory.reserve` |
| 4 | SYSTEM | Apply coupon + compute tax from `TaxConfiguration` (country/division/district — no hardcoded rate); compute shipping from `ShippingZone`/SystemSettings | order: totals computed | log `order.totals` |
| 5 | SYSTEM | Create initial `PaymentTransaction` attempt; for COD → paymentStatus pending; online → gateway session | payment: pending | log `payment.init` |
| 6 | SYSTEM | Online: SSLCommerz callback validated server-side → paymentStatus: paid → orderStatus: processing. COD → remains pending until delivery. | payment: paid/pending | log `payment.verify` |
| 7 | WAREHOUSE_MANAGER / WAREHOUSE_OPERATOR | Pick, pack, mark ready-for-dispatch | orderStatus: ready-for-dispatch | log `order.process` |
| 8 | DELIVERY_COORDINATOR | Assign shipment/courier; mark out-for-delivery | orderStatus: out-for-delivery | log `shipment.assign` |
| 9 | DELIVERY_COORDINATOR / Courier | Deliver to customer | orderStatus: delivered | log `shipment.deliver` |
| 10 | ACCOUNTANT | For COD: verify cash collected via `CodSettlement` (delivery ≠ cash collected — separate steps) | paymentStatus: collected/paid | log `cod.settle` |
| 11 | SYSTEM | Finalize stock (reserved → consumed) | stock: consumed | log `inventory.finalize` |

**Cancel sub-flow:**

| Step | Role | Action | State | Audit |
|---|---|---|---|---|
| C1 | CUSTOMER / CUSTOMER_SUPPORT_AGENT | Request cancel | order: cancel-requested | log `order.cancel.request` |
| C2 | BRANCH_MANAGER / OPERATIONS_MANAGER | Approve cancel (before dispatch) | order: cancelled | log `order.cancel.approve` |
| C3 | SYSTEM | Release reservation idempotently once; if delivered → return flow instead | stock: released | log `inventory.release` |

**Handoffs:** Customer → SYSTEM → Warehouse → Delivery Coordinator → Accountant (COD).

**Approval Gates:** Cancel approved by BRANCH_MANAGER / OPERATIONS_MANAGER (config-driven). COD collection verified by ACCOUNTANT.

**Escalation:** Unpaid online order auto-cancelled after `config.order.autoCancelMinutes` (stock released idempotently).

**Failure Cases:** Insufficient stock → 409; payment timeout → auto-cancel; deliver to unassigned warehouse → 403; COD delivery without settlement → paymentStatus stays pending.

**Business Rule:** COD delivery ≠ cash collected (steps 9 and 10 separate). Order status and payment status are independent. Tax/currency/FX snapshotted per transaction — no hardcoded rates.

---

## 6. COD Courier Settlement Cycle

**Trigger:** Delivery completed; cash collected by courier.

**Steps:**

| Step | Role | Action | State | Audit |
|---|---|---|---|---|
| 1 | DELIVERY_COORDINATOR | Create CodSettlement record for delivered COD orders | settlement: pending | log `cod.settlement.create` |
| 2 | Courier | Remit collected cash (remittance) | settlement: remittance-pending | log `cod.remittance` |
| 3 | ACCOUNTANT | Verify remittance against delivery proof + order total | settlement: verified | log `cod.verify` |
| 4 | ACCOUNTANT | Record collection ledger event exactly once (idempotent) | settlement: settled; paymentStatus: collected | log `cod.collect` |
| 5 | SYSTEM | Reconcile with order; unpaid COD does NOT count as collected revenue | financial: recorded | log `financial.reconcile` |

**Handoffs:** Delivery Coordinator → Courier → Accountant → SYSTEM.

**Approval Gates:** `cod.verify` / `cod.collect` = ACCOUNTANT (`payment.verify`, `payment.refund`). Delivery Coordinator cannot verify own collection (dual control).

**Escalation:** Settlement unverified > `config.escalation.refund.HOURS` → escalate to BUSINESS_OWNER.

**Failure Cases:** Remittance ≠ order total → dispute; duplicate remittance → rejected (idempotency); unverified > 30 days → write-off review.

**Business Rule:** Delivery (step: orderStatus delivered) ≠ cash collected (settlement verified). No unpaid COD contributes to collected revenue. Legacy `collectCodPayment` endpoint refuses by design.

---

## 7. Return + Refund (approved ≠ completed as SEPARATE events)

**Trigger:** CUSTOMER requests return within return window (`config.order.returnWindowDays`).

**Steps:**

| Step | Role | Action | State | Audit |
|---|---|---|---|---|
| 1 | CUSTOMER / CUSTOMER_SUPPORT_AGENT | Create return request (items, reason) | return: requested | log `refund.request` |
| 2 | CUSTOMER_SUPPORT_AGENT | Review eligibility (window, condition) | return: under-review | log `return.review` |
| 3 | WAREHOUSE_MANAGER | Quality inspection; restock or write-off | return: inspected | log `return.inspect` |
| 4 | BRANCH_MANAGER | Approve refund if ≤ `config.approval.refund.L1_MAX` | return: approved | log `refund.approve` |
| 5 | ACCOUNTANT | Approve refund if L1_MAX < amount ≤ `config.approval.refund.L2_MAX` | return: approved | log `refund.approve` |
| 6 | BUSINESS_OWNER / SUPER_ADMIN | Approve refund if > `config.approval.refund.L2_MAX` | return: approved | log `refund.approve` |
| 7 | ACCOUNTANT | Complete refund — execute payout (gateway/original exchange rate) | return: completed; paymentStatus: refunded | log `refund.complete` |
| 8 | SYSTEM | If restocked: `StockMovement`; if written off: damaged stock | stock: adjusted | log `inventory.adjust` |

**Handoffs:** Customer → Support → Warehouse → Branch Manager → Accountant → Owner → Accountant (complete) → SYSTEM.

**Approval Gates:** `refund.approve` chain (BRANCH_MANAGER ≤ L1_MAX; ACCOUNTANT L1–L2_MAX; Owner > L2_MAX). `refund.complete` = ACCOUNTANT only (separate from approve).

**Escalation:** Pending approval > `config.escalation.refund.HOURS` → next approver.

**Failure Cases:** Outside return window → 400; refund amount > order paid → 400; complete without approval → 403; duplicate refund → idempotent reject.

**Business Rule:** "approved" and "completed" are SEPARATE events. Approval authorizes; completion executes payout. Approved refund is NOT completed until ACCOUNTANT executes. Original exchange rate used for multi-currency refunds. No hardcoded tax/refund amounts.

---

## 8. Inventory Adjustment

**Trigger:** WAREHOUSE_MANAGER/WAREHOUSE_OPERATOR adjusts stock (damaged, found, cycle count).

**Steps:**

| Step | Role | Action | State | Audit |
|---|---|---|---|---|
| 1 | WAREHOUSE_OPERATOR / WAREHOUSE_MANAGER | Create stock adjustment (warehouse, product, qty, reason) | adjustment: pending | log `inventory.adjust` |
| 2 | SYSTEM | Compute % of current balance | adjustment: % calculated | log `inventory.calc` |
| 3 | WAREHOUSE_MANAGER | Approve if ≤ `config.approval.stock.L1_PERCENT` (own warehouse) | adjustment: approved | log `inventory.adjust.approve` |
| 4 | BRANCH_MANAGER | Approve if L1_PERCENT < pct ≤ `config.approval.stock.L2_PERCENT` | adjustment: approved | log `inventory.adjust.approve` |
| 5 | BUSINESS_OWNER / SUPER_ADMIN | Approve if > `config.approval.stock.L2_PERCENT` | adjustment: approved | log `inventory.adjust.approve` |
| 6 | SYSTEM | Apply adjustment to `Inventory` (physical/reserved) + `StockMovement` | stock: adjusted | log `inventory.apply` |

**Handoffs:** Operator/WH Manager → Branch Manager → Owner → SYSTEM.

**Approval Gates:** `inventory.adjust` chain per config keys (WAREHOUSE_MANAGER ≤ L1_PERCENT own warehouse; BRANCH_MANAGER L1–L2; Owner > L2).

**Escalation:** Pending > `config.escalation.stock.HOURS` → next approver.

**Failure Cases:** Negative physical stock → 400; warehouse not assigned → 403; adjustment > available → 409.

**Business Rule:** `WAREHOUSE_MANAGER` scope = own warehouse(s), NOT own branch. Conditional atomic updates (`physicalStock >= qty`). Idempotent.

---

## 9. International Order (currency + tax snapshot, no hardcoded rates)

**Trigger:** CUSTOMER places order with international shipping address.

**Steps:**

| Step | Role | Action | State | Audit |
|---|---|---|---|---|
| 1 | CUSTOMER | Place order with international address (country, division, district) | order: pending | log `order.create` |
| 2 | SYSTEM | Validate `config.feature.international.enabled` (config key) | feature: checked | log `feature.check` |
| 3 | SYSTEM | Resolve country config (`CountryConfiguration`: address format, phone, language) | country: resolved | log `country.resolve` |
| 4 | SYSTEM | Resolve tax from `TaxConfiguration` (country/division/district — no hardcoded rate); snapshot taxRate/taxAmount/code per item | tax: snapshotted | log `tax.snapshot` |
| 5 | SYSTEM | Resolve currency: order currency + exchangeRate + originalPrice + displayPrice (converted) per transaction | currency: snapshotted | log `fx.snapshot` |
| 6 | SYSTEM | Compute shipping from `ShippingZone`/SystemSettings (international zone) | shipping: computed | log `shipping.compute` |
| 7 | SYSTEM | Create order + payment attempt; paymentStatus: pending | order: pending | log `order.create` |
| 8 | SYSTEM | Online: gateway validate → paid; COD: pending until settlement | payment: paid/pending | log `payment.verify` |

**Handoffs:** Customer → SYSTEM (all server-side).

**Approval Gates:** `config.feature.international.enabled` must be true; otherwise 403.

**Escalation:** Unpaid > `config.order.autoCancelMinutes` → auto-cancel + release stock.

**Failure Cases:** International disabled → 403; no tax config for country → tax = 0 (not hardcoded); invalid currency → 400; no exchange rate → 400.

**Business Rule:** Store original currency + converted display value separately; store exchange rate per transaction. No hardcoded currency, exchange, or tax amounts. Address hierarchy per country (not Bangladesh format for all).

---

## 10. Campaign Approval

**Trigger:** MARKETING_MANAGER creates a campaign/coupon with a discount.

**Steps:**

| Step | Role | Action | State | Audit |
|---|---|---|---|---|
| 1 | MARKETING_MANAGER | Create campaign/coupon (discount %, scope, dates) | campaign: draft | log `campaign.create` |
| 2 | MARKETING_MANAGER | Submit for approval | campaign: pending-approval | log `campaign.submit` |
| 3 | BRANCH_MANAGER | Approve if discount ≤ `config.approval.campaign.L1_DISCOUNT` | campaign: approved | log `campaign.approve` |
| 4 | BUSINESS_OWNER | Approve if discount > `config.approval.campaign.L1_DISCOUNT` | campaign: approved | log `campaign.approve` |
| 5 | SYSTEM | Activate campaign; enforce coupon redemption idempotency (one per order/customer) | campaign: active | log `campaign.activate` |

**Handoffs:** Marketing → Branch Manager → Owner → SYSTEM.

**Approval Gates:** `campaign.approve` chain (BRANCH_MANAGER ≤ L1_DISCOUNT; BUSINESS_OWNER > L1_DISCOUNT).

**Escalation:** Pending > `config.escalation.campaign.HOURS` → next approver.

**Failure Cases:** Coupon code duplicate → 409; expired dates → 400; discount > 100% → 400; redemption limits exceeded → 409.

**Business Rule:** Coupon redemption idempotent (one per order/customer via `CouponRedemption`). No hardcoded discount percentages.

---

## 11. Stock Transfer (between warehouses)

**Trigger:** WAREHOUSE_MANAGER requests moving stock between warehouses.

**Steps:**

| Step | Role | Action | State | Audit |
|---|---|---|---|---|
| 1 | WAREHOUSE_MANAGER | Create transfer (source warehouse, dest warehouse, product, qty) | transfer: requested | log `inventory.transfer` |
| 2 | SYSTEM | Validate source has sufficient `physicalStock - reservedStock` | transfer: validated | log `inventory.validate` |
| 3 | BRANCH_MANAGER | Approve (same company; warehouses may be in different branches) | transfer: approved | log `inventory.transfer.approve` |
| 4 | WAREHOUSE_OPERATOR (source) | Pick and reserve outbound stock | stock: reserved-outbound | log `inventory.reserve` |
| 5 | SYSTEM | In-transit stock movement | stock: in-transit | log `stock.movement` |
| 6 | WAREHOUSE_OPERATOR (dest) | Receive and put away | stock: received | log `inventory.receive` |
| 7 | SYSTEM | Finalize transfer (source: consumed; dest: available) | transfer: completed | log `inventory.finalize` |

**Handoffs:** Source WH Manager → Branch Manager → Source Operator → Dest Operator → SYSTEM.

**Approval Gates:** `inventory.transfer` = WAREHOUSE_MANAGER (own warehouses) full; approver = BRANCH_MANAGER (company scope). No numeric config key for transfer itself; stock adjustment % limits apply if it counts as adjustment.

**Escalation:** In-transit > configured hours → alert OPERATIONS_MANAGER.

**Failure Cases:** Insufficient source stock → 409; source/dest same warehouse → 400; warehouse not assigned → 403; different companies → 400.

**Business Rule:** Stock moves between warehouses within the same company. Conditional atomic updates. Idempotent transfer reference key.

---

## 12. Employee Onboarding (Invite) — Phase 2

**Trigger:** BRANCH_MANAGER / OPERATIONS_MANAGER / BUSINESS_OWNER invites a new employee.

| Step | Role | Action | State | Audit |
|---|---|---|---|---|
| 1 | BRANCH_MANAGER / OPERATIONS_MANAGER / OWNER | Submit invite (email, role, branch, department) via `POST /api/v1/employees/invite` | invite: pending | log `employee.invite.create` |
| 2 | SYSTEM | Generate single-use token, store `EmployeeInvite`, send acceptance email (Resend) | invite: sent | log `notification.send` |
| 3 | Invitee (email recipient) | Open accept link, set password, confirm name via `POST /api/v1/employees/invite/accept` | invite: accepted | log `employee.invite.accept` |
| 4 | SYSTEM | Create `User` (status active, isVerified true), mark invite used | user: active | log `user.create` |

**Handoffs:** Inviter → SYSTEM → Invitee → SYSTEM.

**Approval Gates:** `employee.invite` permission (matrix). BRANCH_MANAGER limited to own branch (enforced in `inviteService.createInvite`); cross-branch invite → 403.

**Escalation:** Invite token expires after 72 hours (TTL index); unused invites auto-expire.

**Failure Cases:** Email already registered → 409; active invite exists → 409; expired token → 400; cross-branch → 403; missing role/email → 400.

**Business Rule:** Token-based, single-use invitation. Account created ONLY on accept — no pre-created accounts.

---

## 13. Permission Grant / Revoke — Phase 2

**Trigger:** SUPER_ADMIN / BUSINESS_OWNER / BRANCH_MANAGER (with `employee.manage`) grants or revokes additional roles on an employee.

| Step | Role | Action | State | Audit |
|---|---|---|---|---|
| 1 | Authorized manager | Open employee record, select additional roles via `POST /api/v1/employees/:id/roles` | roles[]: updated | log `employee.assign-roles` |
| 2 | SYSTEM | Merge additional roles into `User.roles[]` (union with primary role) | permissions: recomputed | — |
| 3 | Authorized manager | Revoke a role via `DELETE /api/v1/employees/:id/roles` | roles[]: updated | log `employee.revoke-roles` |
| 4 | SYSTEM | Recompute effective permissions from matrix on next request | permissions: recomputed | — |

**Handoffs:** Manager → SYSTEM (immediate effect on next request).

**Approval Gates:** `employee.manage` permission. Primary role cannot be revoked via this flow (use updateEmployee).

**Failure Cases:** Employee not found → 404; invalid role code → 400; manager lacks `employee.manage` → 403.

**Business Rule:** Multi-role = union of permissions from `MATRIX_ROLE_PERMISSION_MAP`. No hardcoded thresholds.

---

## 14. Role Revocation / Status Change — Phase 2

**Trigger:** Authorized manager suspends, deactivates, or reactivates an employee.

| Step | Role | Action | State | Audit |
|---|---|---|---|---|
| 1 | Authorized manager (`employee.manage`) | Set status via `PATCH /api/v1/employees/:id/status` | user.status: active/suspended/deactivated | log `employee.status` |
| 2 | SYSTEM | Set `isBlocked = (status !== active)`; AUTH rejects login for suspended/deactivated | login: blocked | — |
| 3 | SYSTEM | Existing JWTs remain valid until expiry but `canLogin()` rejects on each protected request | session: blocked | — |

**Handoffs:** Manager → SYSTEM (immediate enforcement on next request).

**Approval Gates:** `employee.manage` permission.

**Escalation:** None.

**Failure Cases:** Employee not found → 404; invalid status → 400; manager lacks `employee.manage` → 403.

**Business Rule:** `status` ∈ {active, suspended, deactivated}; `canLogin()` requires status=active, !isBlocked, isVerified. Reversible — reactivate by setting status=active.

---

## 16. Month-End Close (Phase 9)

**Owner:** ACCOUNTANT (full finance), reviewed by BUSINESS_OWNER.
**Routes:** `GET /finance/comprehensive`, `GET /finance/inventory-valuation`, `GET /finance/stock-movement`, `GET /finance/tax-report`, `GET /journal-entries`.

1. ACCOUNTANT runs `GET /finance/comprehensive` for the month: grossSales, discounts, refunds, netSales, cogs, grossProfit, operatingExpenses, netProfit, collectedPayments, pendingCODCollection.
2. ACCOUNTANT runs `GET /finance/inventory-valuation` to record inventory value at cost (available stock × purchaseCost) per warehouse.
3. ACCOUNTANT runs `GET /finance/stock-movement` to review all stock adjustments, reserves, releases, returns for the month.
4. ACCOUNTANT runs `GET /finance/tax-report` to reconcile total tax collected against TaxConfiguration per country.
5. All unverified `FinancialTransaction` records (payment_collection, expense, refund) are reviewed via `PATCH /finance/transactions/:id/verify` → `paymentStatus: verified`.
6. Journal entries drafted in `POST /journal-entries` must balance (totalDebit = totalCredit), then approved via `PATCH /journal-entries/:id/approve` and posted via `PATCH /journal-entries/:id/post`.
7. BUSINESS_OWNER reviews the P&L and signs off on month-end close. NetProfit is distinct from collectedPayments (Sales ≠ Revenue ≠ Cash Collection ≠ Profit — 4 separate figures).
8. All FinanceService mutations are audited via AuditLog (append-only, no edit/delete routes).

## 17. Expense Approval Workflow (Phase 9)

**Owner:** expense requester (any employee) → approver per config threshold → ACCOUNTANT posts ledger.
**Routes:** `POST /expenses`, `PATCH /expenses/:id/approve|reject`, `GET /expenses`, `GET /expenses/summary`.

1. Requester creates expense via `POST /expenses` with category, amount, date, description. Status = `pending-approval`. NO ledger entry is created yet.
2. Approver validates against config thresholds (no hardcoded numbers):
   - BRANCH_MANAGER: amount ≤ `config.approval.expense.L1_MAX`
   - ACCOUNTANT: `L1_MAX < amount ≤ config.approval.expense.L2_MAX`
   - BUSINESS_OWNER / admin: amount > `config.approval.expense.L2_MAX`
   - Unauthorized approver → 403.
3. On `PATCH /expenses/:id/approve`: status → `approved`, `approvedBy`/`approvedAt` set, FinancialTransaction (type `expense`) created exactly once (idempotencyKey `expense:<id>`).
4. On `PATCH /expenses/:id/reject`: status → `rejected` with reason; only pending-approval expenses can be rejected.
5. Approved expenses are immutable (amount/date/region cannot be edited; void and re-enter). Voided expenses create an `expense_reversal` ledger entry.
6. Expense ledger postings are audited via AuditLog (append-only).

## 18. Change Log

| Version | Date | Author | Change |
|---|---|---|---|
| 1.0 | 2026-11-16 | Phase 1.5 | FINAL workflow map. Sections 1–10 completed with steps, handoffs, approval gates, escalation, failure cases, business rules. Refund "approved" vs "completed" separated. COD delivery vs cash collected separated. All thresholds use config keys only. Aligned with ROLE_RESPONSIBILITY_MATRIX.md v1.0. |
| 1.1 | 2026-11-16 | Phase 2 | Added Sections 11–13: Employee Onboarding (invite), Permission Grant/Revoke, Role Revocation/Status Change. All flows reference matrix permissions and config keys only. Aligned with ROLE_RESPONSIBILITY_MATRIX.md v1.1. |
| 1.2 | 2026-11-16 | Phase 4 | Updated Section 3 (Procurement) with exact code routes and permission keys: PR → PO → receive → invoice → payment. Added idempotency key on PO creation. Partial receive support (partially-received / fully-received). Approval threshold `config.approval.purchase.L1_MAX` gates BRANCH_MANAGER vs BUSINESS_OWNER (Q6). |
| 1.3 | 2026-11-16 | Phase 5 | Added Section 4 (Goods Receiving/GRN) with exact code routes and permission keys: GRN creation against approved PO, received/accepted/damaged/rejected quantity tracking, quality inspection, PO status updates (partial/full receive), idempotency key per PO line. Added Section 8 (Inventory Adjustment) with config-based threshold approval (`config.approval.stock.L1_PERCENT`/`L2_PERCENT`), stock adjustment workflow, and stock movement ledger. Added stock reservation/release, warehouse transfer, and low stock alert workflows. All thresholds config-driven via `SystemSetting`. |
| 1.4 | 2026-11-17 | Phase 7 | Extended Section 5 (Order Fulfillment) payment sub-flow with the payment state machine: `Initiated (pending)` → `Authorized (authorized)` → `Captured (captured)` → `Refunded`, each processed at most once via `idempotencyKey`. Added webhook signature verification (HMAC-SHA256, constant-time) on `POST /payment/ipn`. Multi-currency FX snapshot (`currency` + `exchangeRate` + `originalAmount`/`convertedAmount`) captured immutably at payment time. Payment methods expanded: `SSLCOMMERZ`, `BKASH`, `NAGAD`, `CARD`, `INTERNATIONAL`, `COD`, `EMI`. Refund `approved` ≠ `completed` (separate audited events). Section 6 (COD Courier Settlement Cycle) reinforced: delivery (`orderStatus: delivered`) ≠ cash collected (`paymentStatus: collected`); cash recognized only via ACCOUNTANT-verified `CodSettlement`; legacy `collectCodPayment` refuses by design. CSV/Excel reconciliation via `POST /cod-settlements/reconcile` → matched / unmatched / disputed; exceptions to BUSINESS_OWNER. Courier adapter pattern (Pathao / Steadfast / RedX / International / Manual): adapter failure throws (never silent fail). Docs added: `PAYMENT_RULES.md`, `COURIER_INTEGRATION.md`. Tests: `test/phase7-payments.test.js` — 8 pass / 0 fail. |
| 1.5 | 2026-11-17 | Phase 8 | Extended Section 5 (Order Fulfillment) return sub-flow: `requested` → `under-review` → `approved` → `pickup-scheduled` → `received` → `quality-inspection` → `resolved` → `closed`, with `rejected` side state. Quality inspection is a mandatory gate — a return cannot be resolved to a refund unless inspected. Sellable qty restocked to `Inventory` + `StockMovement`; damaged qty → `damagedStock`. Exchange creates a linked replacement `Order`. Refund (`Refund` entity): `requested` → `approved` → `processing` → `completed`/`failed`/`rejected`; `approved` and `completed` are SEPARATE audited events. Config-based refund thresholds (`config.approval.refund.L1_MAX`/`L2_MAX`). Multi-currency refund uses ORIGINAL `exchangeRate` immutably. Support tickets: SLA tracking, internal vs customer-visible notes. Docs added: `RETURN_REFUND_RULES.md`. Tests: `test/phase8-returns.test.js` — 8 pass / 0 fail. |
| 1.6 | 2026-11-17 | Phase 9 | Added Section 16 (Month-End Close) and Section 17 (Expense Approval Workflow). Chart of accounts (AccountingService), FinancialTransaction ledger for every money movement, expenses with category + config-based approval (BM ≤ L1_MAX, ACCT L1–L2_MAX, Owner > L2_MAX), P&L report distinguishing Sales/Revenue/Cash Collection/Profit (4 separate figures). Role-scoped reports: branch-manager sees own warehouse, accountant/business-owner see company-wide. Reports: inventory valuation, stock movement, customer LTV, refund & return rate, tax report. Audit log append-only (no edit/delete routes). Role-specific dashboards with zero fake metrics ("No data yet" when empty). Docs added: `FINANCE_RULES.md`. Tests: `test/phase9-finance.test.js` — 11 pass / 0 fail. |
| 1.4 | 2026-11-17 | Phase 7 | Extended Section 5 (Order Fulfillment) payment sub-flow with the payment state machine: `Initiated (pending)` → `Authorized (authorized)` → `Captured (captured)` → `Refunded`, each processed at most once via `idempotencyKey`. Added webhook signature verification (HMAC-SHA256, constant-time) on `POST /payment/ipn`. Multi-currency FX snapshot (`currency` + `exchangeRate` + `originalAmount`/`convertedAmount`) captured immutably at payment time. Payment methods expanded: `SSLCOMMERZ`, `BKASH`, `NAGAD`, `CARD`, `INTERNATIONAL`, `COD`, `EMI`. Refund `approved` ≠ `completed` (separate audited events). Section 6 (COD Courier Settlement Cycle) reinforced: delivery (`orderStatus: delivered`) ≠ cash collected (`paymentStatus: collected`); cash recognized only via ACCOUNTANT-verified `CodSettlement`; legacy `collectCodPayment` refuses by design. CSV/Excel reconciliation via `POST /cod-settlements/reconcile` → matched / unmatched / disputed; exceptions to BUSINESS_OWNER. Courier adapter pattern (Pathao / Steadfast / RedX / International / Manual): adapter failure throws (never silent fail). Docs added: `PAYMENT_RULES.md`, `COURIER_INTEGRATION.md`. Tests: `test/phase7-payments.test.js` — 8 pass / 0 fail. |

---

## 16. Open Questions (do NOT guess — flag here)

| # | Question | Impact |
|---|----------|--------|
| 1 | Can BRANCH_MANAGER approve purchase above L2_MAX, or only SUPER_ADMIN? | Purchase chain final approver |
| 2 | Is `order.cancel` directly actionable by OPERATIONS_MANAGER, or only via refund chain? | Cancel flow authority |
| 3 | For international orders, who approves FX rate changes — SUPER_ADMIN or a dedicated treasury role? | FX governance |
| 4 | Does stock transfer require BRANCH_MANAGER approval when both warehouses are in the same branch? | Transfer gate granularity |
| 5 | Is there a separate "treasury" role for refund payout execution, or always ACCOUNTANT? | Refund completion role |
