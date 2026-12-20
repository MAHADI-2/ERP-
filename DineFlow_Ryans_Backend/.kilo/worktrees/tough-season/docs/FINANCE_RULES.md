# FINANCE_RULES.md

**Version:** v1.0 (Phase 9)
**Status:** Single Source of Truth — Finance, Reports, Analytics, Audit Logs
**Business Model:** Single-Company Multi-Branch ERP + E-commerce (NOT marketplace)
**Last Updated:** 2026-11-17

---

## 1. Chart of Accounts (`src/AccountingService&controller`, `src/model/ChartOfAccount.js`)

- `ChartOfAccount`: `code` (unique per company), `name`, `type`, `parentAccount`, `isActive`.
- Routes: `GET/POST/PUT/DELETE /chart-of-accounts` (manager+ can list; admin creates/edits/deletes).
- Journal entries (`src/model/JournalEntry.js`): `entryNumber` (unique per company), `entryDate`, `description`, `lines[]` (debit/credit), `status` (draft → pending-approval → approved → posted).
- `createJournalEntry` enforces double-entry: totalDebit === totalCredit (±0.01), else 400.
- `approveJournalEntry` / `postJournalEntry` transition status; each audited.

---

## 2. Financial Transaction Ledger — Every Money Movement (`src/model/FinancialTransaction.js`)

Every money movement is recorded exactly once via an idempotency key:

| Ledger type | Source | Idempotency key |
|-------------|--------|-----------------|
| `payment_collection` | online payment captured | `online-collection:<paymentId>` |
| `cod_collection` | COD settlement verified | `cod-settlement:<settlementId>` |
| `refund` | refund completed | `refund-completed:<refundId>` |
| `expense` | expense approved | `expense:<expenseId>` |
| `expense_reversal` | expense voided | `expense-reversal:<expenseId>` |
| `sale` | paid order recognised | `sale:<orderId>` |

- `FinancialTransaction.paymentStatus`: pending → verified (via `PATCH /finance/transactions/:id/verify`, admin only).
- `amount`, `currency` (uppercase), optional `exchangeRate` snapshot, `occurredAt`, `sourceType`, `sourceId`.
- No money movement is recorded twice — idempotency keys prevent double-posting.

---

## 3. Expenses — Category, Approval, Attachment (`src/model/Expense.js`, `src/ExpenseService&controller`)

- `Expense`: `category`, `categoryId` (→ ExpenseCategory), `amount`, `date`, `reference`, `referenceModel`/`referenceId`, `authorizedBy`, `authorizedByName`, `isVoided`.
- Approval workflow: status `pending-approval` → `approved` / `rejected` / `voided`.
- **Config-based approval thresholds (no hardcoded numbers):**
  - BRANCH_MANAGER: `amount ≤ config.approval.expense.L1_MAX`
  - ACCOUNTANT: `L1_MAX < amount ≤ config.approval.expense.L2_MAX`
  - BUSINESS_OWNER / admin: `amount > config.approval.expense.L2_MAX`
  - Unauthorized approver → 403.
- On approval: ledger entry (type `expense`) created exactly once. On void: `expense_reversal` ledger entry.
- Approved expenses are immutable (amount/date/region cannot be edited; void and re-enter).
- Routes: `POST /expenses`, `PATCH /expenses/:id/approve|reject`, `GET /expenses`, `GET /expenses/summary`.

---

## 4. P&L Report vs Cash Flow — 4 SEPARATE Figures

The P&L (`GET /finance/comprehensive`, `GET /finance/financial`) deliberately keeps these distinct:

| Figure | Meaning | Source |
|--------|---------|--------|
| **Sales** | Gross sales (order subtotal, delivered orders) | Order.subtotal |
| **Revenue** | Net sales = grossSales − discounts − refunds | Order − discounts − refunds |
| **Cash Collection** | Actual cash collected (online + verified COD) | FinancialTransaction payment_collection/cod_collection |
| **Profit** | NetProfit = (netSales − cogs) − operatingExpenses | P&L computation |

- `grossProfit = netSales − cogs`; `netProfit = grossProfit − operatingExpenses`.
- `netProfit` is **not** equal to `collectedPayments` — profit is accrual-based, cash collection is cash-based.
- cogs uses `items.purchaseCost × items.qty` at order time (snapshot-based, not live cost).
- operatingExpenses = approved/ledgered expenses (type `expense`) minus reversals.

---

## 5. Role-Scoped Reports

Data scope is enforced by `buildFinanceWarehouseFilter(user)`:

| Role | Scope |
|------|-------|
| admin | All companies/warehouses |
| business-owner | Company-wide (no warehouse filter) |
| accountant | Company-wide finance (no warehouse filter) |
| branch-manager | Own assigned warehouse(s) only (via EmployeeAssignment) |
| others | Own assigned warehouse(s) only |

Reports:
- `GET /finance/comprehensive` — full P&L + cash + COD pending + supplier outstanding.
- `GET /finance/sales` — sales by period (gross, discounts, orders).
- `GET /finance/outstanding-balances` — supplier outstanding (purchased − paid).
- `GET /finance/warehouse-performance`.
- `GET /finance/inventory-valuation` — available stock × purchaseCost per item, value at cost & retail.
- `GET /finance/stock-movement` — paginated stock movements (adjustment/reserve/release/return/etc.).
- `GET /finance/customer-ltv` — lifetime value per customer (delivered + paid orders).
- `GET /finance/refund-return-rate` — refund rate (refundAmount/grossSales), return rate (returnedOrders/deliveredOrders).
- `GET /finance/tax-report` — totalTax, taxableSales, effectiveTaxRate, tax configurations by country.

---

## 6. Audit Log — Append-Only, Immutable (`src/model/AuditLog.js`, `src/utils/auditLogger.js`)

- Fields: `who` (user), `when` (createdAt), `what` (action), `before/after` (changes), `IP`, `userAgent`, `entity`, `entityId`.
- `auditLog()` only **creates** — there is no update/delete service or route for AuditLog.
- `PATCH/PUT/DELETE /audit-logs/:id` → 404 (no such route). Attempted edits fail.
- Audit log writes are non-fatal (failure never blocks the business action) but every mutation path calls it.
- Preserved forever: no void/delete of audit records.

---

## 7. Dashboards — Role-Specific, No Fake Metrics (`src/DashboardService&controller`)

- Role-specific home dashboard; regional scoping applied for non-admin employees.
- **ZERO placeholder/fake metrics.** When no data exists, figures are `0` / empty arrays (`"No data yet"` semantics), never dummy numbers.
- Empty dashboard (employee with no assigned warehouses) returns zeroed totals.
- Every figure derived from live MongoDB aggregates — no hardcoded values.

---

## 8. Verification (Phase 9 tests)

`test/phase9-finance.test.js` — 11 tests, 11 pass / 0 fail:
- P9-T1 expense approval workflow (BM L1 / ACCT L2 / Owner > L2; idempotent ledger; rejected not re-approvable).
- P9-T2 branch manager cannot see another branch's sales (warehouse-scoped).
- P9-T3 accountant sees all finance (company-wide).
- P9-T4 P&L balances (netSales = gross − disc − ref; grossProfit = netSales − cogs; netProfit = grossProfit − opex; Profit ≠ Cash).
- P9-T5 customer LTV report aggregates per customer.
- P9-T6 refund & return rate report.
- P9-T7 tax report by country config.
- P9-T8 inventory valuation report.
- P9-T9 stock movement report paginated.
- P9-T10 dashboard has NO fake metrics (zeros when empty).
- P9-T11 audit log immutable (no edit route; original unchanged).

Run with: `TESTS_USE_MONGO_URL_TEST=true node --test --test-concurrency=1 test/phase9-finance.test.js`
