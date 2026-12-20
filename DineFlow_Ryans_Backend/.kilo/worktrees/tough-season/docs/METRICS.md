# Metric definitions

The dashboard, order-list summaries, reports, finance reports, and inventory valuation use the shared metric calculations in `src/AnalyticsService&controller/metricsService.js`. Monetary aggregates respect the selected warehouse scope. Order and ledger date filters use Asia/Dhaka day boundaries.

## Financial metrics

| Metric | Definition and source |
| --- | --- |
| Gross sales | Sum of `Order.subtotal` for delivered orders with payment status `paid` or `collected`, filtered by order `createdAt`. |
| Discounts | Sum of `Order.discount` for the same delivered and paid/collected orders. |
| Refunds | Sum of `FinancialTransaction.amount` where `type` is `refund`, filtered by ledger `occurredAt`. |
| Net sales | Gross sales minus discounts minus refunds. |
| COGS | Sum of each qualifying `Order.items.purchaseCost * qty`; `purchaseCost` is the order-time cost snapshot. |
| Gross profit | Net sales minus COGS. If any qualifying order item has a missing or non-positive cost snapshot, gross profit is `null`, with `costWarning` and `costMissingCount`; the UI must not display zero as a substitute. |
| Operating expenses | Sum of non-voided `Expense.amount` for the selected period, filtered by expense date. |
| Net profit | Gross profit minus operating expenses; `null` when gross profit is unavailable due to missing cost. |
| Collected payments | Sum of verified `FinancialTransaction` entries with type `payment_collection` or `cod_collection`, filtered by ledger `occurredAt`. |
| Pending COD | Sum and count of delivered COD orders whose payment status is neither paid nor collected, filtered by order `createdAt`. |

When `from`/`to` are omitted, period-based financial summaries default to the selected `range` (monthly unless specified). Explicit date filters take precedence. The dashboard's `today` figures are operational daily totals and are not the period-summary fields.

## Inventory metrics

| Metric | Definition and source |
| --- | --- |
| Physical stock | Sum of `Inventory.physicalStock`. |
| Reserved stock | Sum of `Inventory.reservedStock`. |
| Available stock | `max(0, physicalStock - reservedStock - inTransitStock)`. |
| Inventory value at cost | Available stock multiplied by the product-variant purchase cost when present, otherwise the product purchase cost. Missing costs contribute no value and increment `stockCostMissingCount`. |
| Inventory value at retail | Available stock multiplied by variant price when present, otherwise product price. |
| Low stock / out of stock | Counts derived from available stock and the inventory/product minimum-stock threshold. |

Inventory valuation is a current snapshot, not a date-period calculation. Purchase orders do not directly alter the snapshot; received quantities must be reflected in `Inventory`.

## API fields and access

- `/finance/comprehensive`, `/finance/sales`, and `/finance/inventory-valuation` are the finance-authorized sources for finance screens.
- `/admin/dashboard/comprehensive`, `/staff/dashboard`, `/staff/reports`, and `/orders/admin/all` use the shared financial summary when the caller has `finance.view`; controllers omit or redact financial amounts otherwise.
- `/inventory` returns shared stock summary fields. Cost/retail valuation fields are omitted unless the caller has `finance.view`.
- Financial order summaries use `from`, `to`, `range`, and warehouse scope; page, search, payment-status, and order-status filters affect the order list, not the period summary.
