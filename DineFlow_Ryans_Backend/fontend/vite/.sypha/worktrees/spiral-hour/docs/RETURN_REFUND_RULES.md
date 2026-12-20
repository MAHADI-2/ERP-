# RETURN_REFUND_RULES.md

**Version:** v1.0 (Phase 8)
**Status:** Single Source of Truth — Returns, Refunds, and Customer Support
**Business Model:** Single-Company Multi-Branch ERP + E-commerce (NOT marketplace)
**Last Updated:** 2026-11-17

---

## 1. Returns

### Return lifecycle (`src/model/Return.js`, `src/ReturnService&controller/returnService.js`)
States (each transition validated by `RETURN_TRANSITIONs`, processed at most once via `idempotencyKey`):

```
requested → under-review → approved → pickup-scheduled → received → quality-inspection → resolved → closed
                                                        ↘ rejected (from any pre-inspection state)
```

- `requestReturn(customer, body)`: creates a Return for a **delivered** order, validates the return window (config key `return.windowDays`, default 7 days), verifies returned qty ≤ unreturned qty on the order, and records `returnQuantities` on the order. Idempotent per `idempotencyKey`.
- `updateReturnStatus(id, { status, note }, employee)`: warehouse-scoped (employee must have access to the return's warehouse unless admin). On `rejected`, decrements `returnQuantities`. On `closed`, sets order status `returned`.
- `processQualityInspection(id, { inspectedBy, items, notes }, employee)`: only from `received`. For each item: `sellable + damaged + rejected == quantity`. Sellable qty is restocked to `Inventory` (+ `StockMovement` operation `returned`); damaged qty goes to `damagedStock`. Sets status `quality-inspection`. Warehouse-scoped.
- `processResolution(id, { resolution, refundAmount, note }, employee)`: only from `quality-inspection`. Resolution types: `refund`, `replacement`, `exchange`, `store-credit`.
  - `refund`: creates a `Refund` request (capped at amount paid + returned-item value, ledger written only at completion).
  - `exchange`/`replacement`: creates a linked replacement `Order` (`isReplacement: true`, `replacementOf → Return`), restocked from sellable qty.
- `closeReturn(id, { note }, employee)`: only from `resolved`. Sets status `closed`, order `returned`.

### Key rule: Return without inspection cannot trigger a refund
`processResolution` requires status `quality-inspection`. A return in `requested`, `under-review`, `approved`, `pickup-scheduled`, or `received` cannot be resolved to a refund. Inspection (`processQualityInspection`) is a mandatory gate.

---

## 2. Refunds (SEPARATE entity from Return)

### Refund lifecycle (`src/model/Refund.js`, `src/RefundService&controller/refundService.js`)
States (approved ≠ completed — **separate, audited events**):

```
requested → approved → processing → completed / failed / rejected
```

- `createRefundRequest(...)`: status `requested`. Caps amount at `min(amountPaid, returned-item value)`. Captures the order's `currency` and `exchangeRate` as an immutable snapshot. Idempotent per `idempotencyKey`.
- `approveRefund(id, approver, ...)`: `requested` → `approved`. **Config-based thresholds** (no hardcoded numbers):
  - BRANCH_MANAGER: amount ≤ `config.approval.refund.L1_MAX`
  - ACCOUNTANT: `L1_MAX < amount ≤ L2_MAX`
  - BUSINESS_OWNER / SUPER_ADMIN: amount > `L2_MAX`
  - Unauthorized approver → 403.
- `startRefundProcessing(id, ...)`: `approved` → `processing` (ACCOUNTANT executes).
- `completeRefund(id, ...)`: `processing` → `completed`. Writes a `FinancialTransaction` (type `refund`) exactly once (idempotencyKey `refund-completed:<id>`), using the **original exchange rate snapshot** (never today's rate). Ledger amount converted using `claimed.exchangeRate`.
- `failRefund(id, ...)`: `failed`.

### Multi-currency refund immutability
- `Refund.exchangeRate` = order's exchange rate at request time (immutable).
- `FinancialTransaction.exchangeRate` = same original rate, used for the base-currency conversion.
- Never uses today's rate.

### Audit (both events captured separately)
- `refund.approve` audit entry on approval.
- `refund.complete` audit entry on completion.
- These are distinct `AuditLog` documents (approver vs processor, different timestamps).

---

## 3. Support Tickets (`src/model/SupportTicket.js`, `src/SupportTicketService&controller/supportTicketService.js`)

- Creation (`createSupportTicket`): ticket number `TKT-XXXXXX`, status `open`, category, priority, SLA thresholds from SystemSettings (`sla.responseMinutes`, `sla.resolutionMinutes`).
- Assignment (`assignSupportTicket`): records `firstResponseAt` (first staff response SLA).
- Status update (`updateSupportTicket`): tracks `resolutionDate`/`slaResolvedAt` on resolved/closed; computes SLA breach.
- Notes separation:
  - `addInternalNote` → `internalNotes[]` (staff-only, never visible to customer).
  - `addCustomerNote` → `customerNotes[]` (customer-visible, `isVisibleToCustomer: true`).
- SLA tracking: `slaResponseMinutes`, `slaResolutionMinutes`, `slaBreached`, `slaRespondedAt`, `slaResolvedAt`.
- Links to `order` / `return` / `refund` via `order` ref + `orderNumber`; category includes `return`/`refund`.

Routes: `POST /support-tickets`, `PATCH /:id/assign`, `POST /:id/internal-notes`, `POST /:id/customer-notes`.

---

## 4. Verification (Phase 8 tests)

`test/phase8-returns.test.js` — 8 tests, 8 pass / 0 fail:
- P8-T1: refund without approval is blocked (complete of a requested refund rejected).
- P8-T2: config threshold respected (change L1_MAX/L2_MAX → approval behavior changes across BM/ACCT/OWNER tiers).
- P8-T3: return without inspection cannot trigger a refund (inspection is a mandatory gate).
- P8-T4: exchange creates a linked replacement order correctly.
- P8-T5: multi-currency refund uses the ORIGINAL exchange rate snapshot (immutable, not today's rate).
- P8-T6: audit log captures "approved" AND "completed" as separate entries.
- P8-T7: support ticket SLA tracking (response + resolution from SystemSettings).
- P8-T8: internal notes vs customer-visible notes.

Run with: `TESTS_USE_MONGO_URL_TEST=true node --test --test-concurrency=1 test/phase8-returns.test.js`
