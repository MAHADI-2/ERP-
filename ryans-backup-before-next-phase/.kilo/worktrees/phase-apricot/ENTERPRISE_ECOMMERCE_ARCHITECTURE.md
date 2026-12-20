# Enterprise E-commerce Upgrade: Architecture Inspection and Plan

## Inspection scope

This report is based on the backend source, not a live database inspection. No
production records, indexes, query statistics, or MongoDB topology were read.
The `.env` file was not inspected. Transaction support must be verified against
the deployment before transactional write workflows are enabled.

The backend is an Express 5 ES-module application using Mongoose. Route
registration is centralized in `src/api.js`; business logic lives in feature
service/controller folders; Mongoose schemas live in `src/model/`. Existing
transactions are attempted in order and inventory operations, but the code
does not check whether the MongoDB deployment supports transactions or fail
with a clear infrastructure error.

## Existing architecture findings

- **Identity:** `User` combines customer and employee identity. `role` is an
  enum (`user`, `admin`, `manager`, `sr`, `marketing`); employee regional scope
  is stored as four singular `assigned*` references on the user.
- **Geography:** `Division -> District -> Upazila -> Warehouse` references
  exist. Unique indexes protect division names, district-within-division,
  upazila-within-district, and inventory product/warehouse pairs.
- **Catalog and stock:** `Category`, `Product`, `Inventory`, and
  `StockMovement` already exist. Inventory has physical and reserved counts,
  but order fulfillment currently chooses inventory by product only, rather
  than by the resolved warehouse. Stock updates are not guarded by conditional
  atomic predicates, and order reservation/release/finalization are not
  consistently idempotent.
- **Orders and payments:** `Order` embeds price/cost item snapshots and status
  history. `PaymentTransaction` already represents gateway/COD payment
  records. Order creation attempts a MongoDB transaction, but can assign
  `unpaid`, which is not an allowed `Order.paymentStatus` value. Payment
  initialization can create duplicate payment records, while successful
  callback processing updates the order separately from the transaction.
- **Financial records:** `Expense` exists. Reports are mostly order-derived,
  do not use a normalized source-event ledger, and some dashboards count
  unpaid orders as revenue. `Order` snapshots include purchase cost, so
  historical COGS can be preserved if used consistently.
- **Regional authorization:** `regionalAccess` compares client-supplied IDs
  against one user assignment, and is attached to only some routes. Several
  list and mutation handlers instead apply partial regional filters internally;
  other employee endpoints have no uniform region-based filtering.
- **Existing traceability:** `AuditLog`, embedded `Order.statusHistory`, and
  `StockMovement` exist. Audit writes are often best-effort and swallowed.
- **Missing first-class entities:** No standalone role, employee, employee
  assignment, inventory reservation, order-status-history, return,
  financial-transaction, expense-category, coupon-redemption, call-session,
  or SMS-log model is present. `Coupon.usedBy` is an unbounded embedded array.
  Existing directives, notifications, campaigns, and coupons should be
  extended, not duplicated.
- **Testing:** `npm test` is a placeholder and there are no existing backend
  tests configured.

## Existing-to-target schema mapping

| Logical collection | Existing implementation | Planned disposition |
|---|---|---|
| `users` | `User` | Keep customers and employee login identity here. |
| `roles` | `User.role` enum | Keep the current role enum as the authorization source; do not add a redundant roles collection absent role-management requirements. |
| `employees` | Employee-role `User` documents | Keep employee profile/auth in `User`; avoid duplicate identity records. |
| `employeeAssignments` | `User.assignedDivision/District/Upazila/Warehouse` | Add assignment records to support multiple, effective-dated regional scopes; migrate reads to assignments while preserving legacy fields during transition. |
| `divisions` | `Division` | Keep and validate parent-child relationships. |
| `districts` | `District` | Keep and validate parent-child relationships. |
| `upazilas` | `Upazila` | Keep and validate parent-child relationships. |
| `warehouses` | `Warehouse` | Keep; validate the region hierarchy. |
| `categories` | `Category` | Keep. |
| `products` | `Product` | Keep catalog data; historical price/cost belongs in an order snapshot. |
| `inventories` | `Inventory` | Keep unique `(product, warehouse)` inventory. |
| `stockMovements` | `StockMovement` | Keep as append-only inventory event history. |
| `inventoryReservations` | None | Add one reservation per order/product/warehouse allocation with unique idempotency key and lifecycle state. |
| `orders` | `Order` | Keep customer, immutable item snapshots, totals, order state, and separate payment state. |
| `payments` | `PaymentTransaction` | Evolve as the payment-attempt collection; keep multiple attempts per order. |
| `orderStatusHistories` | `Order.statusHistory` embedded array | Add an append-only history collection and temporarily preserve the embedded field for compatibility. |
| `returns` | None | Add explicit return cases and resolution state. |
| `financialTransactions` | None | Add source-linked sales, collection, refund, return, expense, and settlement adjustment records. |
| `expenses` | `Expense` | Keep; link each expense to a source event where applicable. |
| `expenseCategories` | `Expense.category` string | Add a category master and retain a migration-compatible category label. |
| `campaigns` | `Campaign` | Keep. |
| `coupons` | `Coupon` | Keep coupon configuration. |
| `couponRedemptions` | `Coupon.usedBy/usedCount` | Add one redemption per order/customer and make redemption idempotent; keep counters only as derived/compatibility data. |
| `directives` | `Directive` | Keep. |
| `notifications` | `Notification` | Keep. |
| `auditLogs` | `AuditLog` | Keep and make critical action recording part of the same transaction when supported. |
| `callSessions` | No model found | Add a persistent call-session model only if calls are intended to survive process restarts. |
| `smsLogs` | No model found | Add provider outcome and source references for auditable SMS attempts. |

Other product features (`Brand`, carts, wishlists, reviews, warranty, builders,
and price history) are outside the requested logical collection list and remain
unchanged.

## Entity relationship map

```mermaid
erDiagram
  USER ||--o{ EMPLOYEE_ASSIGNMENT : receives
  DIVISION ||--o{ DISTRICT : contains
  DISTRICT ||--o{ UPAZILA : contains
  UPAZILA ||--o{ WAREHOUSE : serves
  PRODUCT ||--o{ INVENTORY : stocked_as
  WAREHOUSE ||--o{ INVENTORY : stores
  PRODUCT ||--o{ STOCK_MOVEMENT : changes
  WAREHOUSE ||--o{ STOCK_MOVEMENT : records
  ORDER ||--o{ INVENTORY_RESERVATION : reserves
  INVENTORY ||--o{ INVENTORY_RESERVATION : allocates
  USER ||--o{ ORDER : places
  ORDER ||--o{ ORDER_ITEM_SNAPSHOT : contains
  ORDER ||--o{ PAYMENT : attempts
  ORDER ||--o{ ORDER_STATUS_HISTORY : tracks
  ORDER ||--o{ RETURN : may_have
  ORDER ||--o{ COUPON_REDEMPTION : redeems
  USER ||--o{ COUPON_REDEMPTION : makes
  FINANCIAL_TRANSACTION }o--|| SOURCE_EVENT : references
  EXPENSE_CATEGORY ||--o{ EXPENSE : classifies
  CAMPAIGN }o--o{ COUPON : promotes
  USER ||--o{ AUDIT_LOG : performs
  USER ||--o{ NOTIFICATION : receives
  USER ||--o{ CALL_SESSION : participates
  USER ||--o{ SMS_LOG : initiates
```

`ORDER_ITEM_SNAPSHOT` and `SOURCE_EVENT` in this diagram are conceptual
subdocuments/references, not requirements for their own collections. Order item
snapshots belong in the order because they are bounded checkout data; status
history, payment attempts, stock events, and financial events are independently
queried/audited and belong in separate collections.

## Target model definitions and index strategy

Model definitions will follow existing Mongoose conventions and retain existing
models where equivalent. The critical new/extended model shapes are:

- **EmployeeAssignment:** `{ employee, role, division?, district?, upazila?,
  warehouse?, activeFrom, activeTo?, isActive, createdBy }`. Validate referenced
  hierarchy and require at least one scope. Index `{ employee, isActive,
  activeFrom, activeTo }` and each active region scope used by protected
  queries.
- **InventoryReservation:** `{ order, product, warehouse, quantity,
  referenceKey, status: reserved|released|consumed, reservedAt, releasedAt?,
  consumedAt? }`. Unique `{ referenceKey }`; unique `{ order, product,
  warehouse }`; supporting `{ warehouse, status }`.
- **Payment (existing PaymentTransaction):** `{ order, user, attemptNumber,
  tranId, method, amount, currency, status, gateway references, validatedAt }`.
  Unique sparse `tranId` and gateway validation ID; `{ order, attemptNumber }`
  unique; `{ order, status }` for history/reconciliation.
- **OrderStatusHistory:** `{ order, status, note, actor, actorName, occurredAt,
  sourceEventId? }`. Index `{ order, occurredAt }`.
- **Return:** `{ order, customer, items:[{product, qty, unitPrice, purchaseCost}],
  reason, status, refundAmount, warehouse?, requestedAt, resolvedAt?,
  resolvedBy? }`. Index `{ order, createdAt }` and `{ status, createdAt }`.
- **FinancialTransaction:** `{ type, amount, currency, occurredAt, sourceType,
  sourceId, order?, payment?, expense?, return?, adjustmentReference?,
  regionRefs, idempotencyKey }`. Unique `idempotencyKey`; `{ type, occurredAt }`
  and `{ sourceType, sourceId }`.
- **ExpenseCategory:** `{ name, code, isActive }`. Unique normalized `code`.
- **CouponRedemption:** `{ coupon, customer, order, discount, redeemedAt,
  status }`. Unique `{ coupon, order }`, plus `{ coupon, customer }` for
  once-per-customer validation.
- **SmsLog / CallSession:** source-linked, timestamped records; index by
  provider/reference and relevant user/session time. Provider payloads must
  exclude credentials and unnecessary sensitive data.

Existing unique inventory `{ product, warehouse }`, order number, user email,
coupon code, and catalog identifiers remain. Do not create indexes solely by
guessing: validate existing duplicates before deploying new unique indexes.
For orders, preserve item-level snapshots and index `{ user, createdAt }`,
`{ warehouse, createdAt }`, `{ orderStatus, paymentStatus, createdAt }`.
Index changes require a duplicate/data preflight against the actual deployment.

## API relationship plan

Continue the existing `/api/v1` Express router and feature service/controller
pattern. Add/extend endpoints only where existing routes do not cover the
workflow:

- Employee assignment management under `/employees/:id/assignments`; admin
  writes assignments, and employee read scopes derive from active records.
- Order history under `/orders/:id/history`; all order status changes append a
  history event.
- Inventory reservation operations remain internal to order checkout/cancel/
  delivery, with explicit administrative reservation APIs only if required.
- Payment attempts remain per-order and callbacks identify a unique transaction
  attempt; only server-side gateway validation may mark an online attempt paid.
- Return lifecycle under `/orders/:id/returns` and `/returns/:id` with
  region-scoped employee handling.
- Financial reports use financial transactions and immutable order snapshots;
  expenses and collection operations create source-linked ledger entries.
- Apply authorization scopes in query construction and object-level service
  checks, not only by comparing client-supplied URL/body IDs in middleware.

Existing order, inventory, payment, expenses, campaigns, directives,
notifications, audit, and regional route families are retained.

## Order workflow

1. Authenticate the customer; resolve the customer-owned address and validate
   referenced geography on the server.
2. Resolve fulfillment inventory in the selected warehouse; rebuild every item
   and price/cost snapshot from trusted catalog records.
3. In a MongoDB transaction, create the pending order, guarded inventory
   reservations, stock movements, initial status event, initial payment attempt,
   and coupon redemption. A duplicate idempotency key returns its original
   order without reserving stock again.
4. Keep `orderStatus` and `paymentStatus` independent. A COD order starts with
   payment `pending`. Online payment stays pending until verified.
5. Append status history on every transition; reject illegal/backward changes.
6. On cancellation, release only active reservations once. On delivery, consume
   only active reservations once. Do not alter unrelated inventory.

## Inventory workflow

Use the unique product/warehouse inventory row and conditional updates such as
`physicalStock >= requested quantity` and
`physicalStock - reservedStock >= requested quantity`. Reservations are
identified by a unique order/product/warehouse reference. Release and consume
transitions are conditional on reservation state, so retries cannot apply
twice. Never derive fulfillment stock from the product-wide display counter.
Update any compatibility aggregate from inventory in the same transaction.

When transaction topology is unavailable, multi-document order/inventory/
payment/ledger mutations must fail before writes with a clear deployment
requirement. Do not silently run these workflows as separate writes.

## Payment workflow

- COD: create a pending payment attempt; only an authorized, region-scoped
  collection operation records the actual amount, collector, and collection
  timestamp and marks the attempt collected/paid. No unpaid COD contributes to
  collected revenue.
- SSLCommerz: create an attempt for each gateway session. Verify callback/IPN
  against the backend using the gateway validation API, transaction ID, amount,
  currency, and expected order. Atomically claim a pending attempt/order and
  create the collection ledger event exactly once.
- Failed/cancelled attempts remain in payment history. A failed retry must not
  overwrite another attempt or a successful attempt.

## Financial calculation rules

Use source-linked financial events for sales recognition, payment collections,
refunds, returns, expenses, and settlement adjustments, each with a unique
idempotency reference. Never infer collections from order totals alone.
Calculate COGS from `Order.items[].purchaseCost * qty`, never today's product
cost. Do not subtract the same refund/expense twice. Reports should distinguish
recognized delivered sales from cash/payment collections. Build inclusive
reporting windows in `Asia/Dhaka`, then convert boundaries to UTC for database
queries; group by Dhaka calendar periods.

## Regional authorization rules

Admin has global scope. Manager, SR, and Marketing scope comes only from active
`EmployeeAssignment` documents; legacy singular fields are a migration bridge,
not authority when an active assignment model is in use. Resolve requested
warehouse and geography IDs to their actual parent chain and verify the
employee's assignment contains that location. Every protected read and write
must apply that scope in the database query or object-level check; missing
assignments grant no regional access. Do not trust IDs merely because middleware
received them from the client.

## Incremental implementation sequence

1. Build the first-class assignment, reservation, status-history, return,
   expense-category, coupon-redemption, financial-transaction, call-session,
   and SMS-log models without duplicating equivalent existing models.
2. Centralize transaction capability checks and fail closed when transactions
   are unavailable.
3. Correct order payment-state handling; make reservation/release/consume
   guarded, warehouse-specific, and idempotent.
4. Make payment attempts independent and callback success processing atomic
   and idempotent; record COD collection facts.
5. Enforce assignment-based filtering and object-level regional checks across
   protected APIs.
6. Add source-linked financial events and Dhaka-time report boundaries.
7. Add backend tests for duplicate checkout, concurrent/insufficient stock,
   repeated release/finalize, payment callback retries, COD revenue, regional
   isolation, and financial period/cost calculations. Do not seed dashboard
   filler data.

## Implementation and verification status

Implemented against the inspected source:

- Added first-class assignment, reservation, status-history, return,
  expense-category, coupon-redemption, financial-transaction, call-session,
  and SMS-log models while retaining existing identity, catalog, and campaign
  models.
- Added transaction topology checks that fail closed on standalone MongoDB,
  warehouse-specific inventory reservation/finalization, stock operation
  idempotency keys, payment-attempt tracking, COD collection records, regional
  assignment checks, return quantity reservation, and Dhaka-time report
  windows.
- Added focused Node.js tests for transaction fail-closed behavior and core
  schema/index invariants. These are unit-level checks, not replica-set
  integration tests.

## Deployment and verification requirements

The local source does not establish whether the configured MongoDB server is a
replica set or sharded cluster. Before production rollout, confirm transaction
support, preflight data for new unique indexes, and migrate legacy employee
assignments and embedded order histories/coupon usage without deleting legacy
data. Replica-set integration tests for concurrent stock changes, payment
callbacks, and regional isolation remain deployment-gated; the automated
source-level tests do not replace them. No production migration or live
database index change has been run. Refund execution is not implemented:
return receipt and return value reporting are separate from recording an
actual payment refund, which needs an approved gateway/refund policy and
settlement workflow.
