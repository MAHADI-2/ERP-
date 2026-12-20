# INVENTORY_RULES.md

# Inventory Rules

**Version:** v1.0 (Phase 5)
**Status:** Single Source of Truth — Inventory Rules
**Business Model:** Single-Company Multi-Branch ERP + E-commerce (NOT marketplace)
**Last Updated:** 2026-11-16

---

## 1. Overview

The Inventory module manages stock across warehouses, tracking physical stock, reserved stock, in-transit stock, and damaged stock. All inventory changes flow through `StockMovement` ledger entries, ensuring full auditability.

---

## 2. Inventory Model (`src/model/Inventory.js`)

Each inventory record tracks stock for a specific product/variant at a specific warehouse:

| Field | Type | Description |
|-------|------|-------------|
| `product` | ObjectId | Product reference |
| `productVariant` | ObjectId | Product variant reference (optional) |
| `warehouse` | ObjectId | Warehouse reference |
| `physicalStock` | Number | Physical units on hand |
| `reservedStock` | Number | Units reserved for orders |
| `inTransitStock` | Number | Units in transit (transfers) |
| `damagedStock` | Number | Damaged units (not sellable) |
| `minStockThreshold` | Number | Low stock alert threshold |
| `reorderLevel` | Number | Reorder level |
| `batches[]` | Array | Batch/lot tracking with expiry dates |

**Virtual fields:**
- `availableStock` = `physicalStock - reservedStock - inTransitStock` (sellable stock)
- `totalStockValue` = sum of `batch.quantityAvailable * batch.costPrice`

**Indexes:**
- `{ product: 1, warehouse: 1, productVariant: 1 }` (unique)
- `{ warehouse: 1, physicalStock: 1 }`
- `{ "batches.expiryDate": 1 }`

---

## 3. StockMovement Ledger (`src/model/StockMovement.js`)

Every inventory change creates a `StockMovement` record:

| Field | Type | Description |
|-------|------|-------------|
| `product` | ObjectId | Product reference |
| `productVariant` | ObjectId | Product variant reference |
| `warehouse` | ObjectId | Warehouse reference |
| `previousQuantity` | Number | Stock level before change |
| `changedQuantity` | Number | Change amount (positive or negative) |
| `newQuantity` | Number | Stock level after change |
| `operation` | Enum | Operation type (see below) |
| `referenceType` | Enum | Reference type (order, transfer, adjustment, purchase, manual) |
| `referenceId` | ObjectId | Reference document ID |
| `idempotencyKey` | String | Idempotency key (unique, sparse) |
| `employee` | ObjectId | User who made the change |
| `employeeName` | String | Employee name |
| `reason` | String | Human-readable reason |
| `timestamp` | Date | Timestamp of change |
| `batchNumber` | String | Batch/lot number |
| `expiryDate` | Date | Product expiry date |

**Operations:**
| Operation | Description |
|-----------|-------------|
| `stock-in` | Stock received into warehouse |
| `stock-out` | Stock removed from warehouse |
| `stock-transfer` | Stock moved between warehouses |
| `stock-adjustment` | Manual stock level adjustment |
| `reserve` | Stock reserved for an order |
| `release` | Reserved stock released |
| `damaged` | Stock marked as damaged |
| `returned` | Stock returned to sellable |
| `order-reserve` | Stock reserved for customer order |
| `order-release` | Order reservation released |
| `order-finalize` | Order stock finalized (consumed) |
| `transfer-dispatch` | Stock dispatched from source warehouse |
| `transfer-receive` | Stock received at destination warehouse |
| `transfer-discrepancy` | Discrepancy during transfer |

---

## 4. Business Rules

| Rule | Description |
|------|-------------|
| **Only ACCEPTED qty increases sellable stock** | GRN receipts only increase `physicalStock` for `acceptedQuantity` (not `damagedQuantity` or `rejectedQuantity`) |
| **Damaged/rejected tracked separately** | Damaged stock goes to `damagedStock`, rejected stock is not counted as available |
| **Every movement logged** | Every inventory change creates a `StockMovement` record with user, reason, reference, and timestamp |
| **No direct stock edit** | Stock can only be changed through `StockMovement` operations, never direct inventory updates |
| **No negative stock** | Stock cannot go negative unless `config.stock.allowNegative` is `true` |
| **Idempotent operations** | All stock operations support idempotency keys to prevent duplicate processing |

---

## 5. Stock Reservation & Release

### Reservation (`src/model/InventoryReservation.js`)

Reservations block stock for customer orders:

| Field | Type | Description |
|-------|------|-------------|
| `order` | ObjectId | Order reference |
| `referenceType` | Enum | `order` or `manual` |
| `referenceId` | ObjectId | Reference document ID |
| `product` | ObjectId | Product reference |
| `warehouse` | ObjectId | Warehouse reference |
| `quantity` | Number | Reserved quantity |
| `referenceKey` | String | Unique idempotency key |
| `status` | Enum | `reserved`, `released`, `consumed` |
| `reservedAt` | Date | Reservation timestamp |
| `releasedAt` | Date | Release timestamp |
| `consumedAt` | Date | Consumption timestamp |

**Rules:**
- Reservations reduce `availableStock` but not `physicalStock`
- Released reservations restore `availableStock`
- Consumed reservations reduce `physicalStock` (stock finalized)

### Stock Reservation Policy

The `config.stock.policy` setting controls when stock is reserved:
- `"on_order"` (default): Stock reserved when order is placed
- `"on_payment"`: Stock reserved when payment is received

---

## 6. Stock Adjustment & Approval Thresholds

Stock adjustments are gated by config-based thresholds:

| Approver | Approval Limit | Config Key |
|----------|---------------|------------|
| WAREHOUSE_MANAGER | ≤ `config.approval.stock.L1_PERCENT` | `approval.stock.L1_PERCENT` |
| BRANCH_MANAGER | L1_PERCENT < pct ≤ L2_PERCENT | `approval.stock.L2_PERCENT` |
| BUSINESS_OWNER/SUPER_ADMIN | > `config.approval.stock.L2_PERCENT` | N/A |

**Defaults:** `L1_PERCENT = 10`, `L2_PERCENT = 25`

---

## 7. Low Stock Alerts

The `stock.lowStockThreshold` setting (default: 5) defines when a warehouse/product combination is considered low stock. The `lowStockAlerts` endpoint returns all inventory items where `availableStock <= threshold`.

---

## 8. Stock Transfer Between Warehouses

Stock transfers follow this lifecycle:

1. **Requested** - Transfer requested, no stock moved yet
2. **Approved** - Transfer approved by authorized role
3. **Dispatched** - Stock reserved at source, moved to `inTransitStock`
4. **Received** - Stock received at destination, added to `physicalStock`
5. **Completed** - Transfer finalized

**Discrepancy handling:**
- Short shipment: In-transit stock cleared, `transfer-discrepancy` movement recorded
- Damaged in transit: Damaged stock separated at destination
- Over-receipt: Not allowed (received qty cannot exceed dispatched qty)

---

## 9. API Endpoints

### Inventory

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| GET | `/api/v1/inventory` | `inventory.view` | List inventory with filtering |
| POST | `/api/v1/inventory/stock-in` | `inventory.receive` | Add stock to warehouse |
| POST | `/api/v1/inventory/stock-out` | `inventory.adjust` | Remove stock from warehouse |
| POST | `/api/v1/inventory/stock-transfer` | `inventory.transfer` | Create stock transfer |
| POST | `/api/v1/inventory/stock-transfer/:id/approve` | `inventory.transfer` | Approve transfer |
| POST | `/api/v1/inventory/stock-transfer/:id/dispatch` | `inventory.transfer` | Dispatch transfer |
| POST | `/api/v1/inventory/stock-transfer/:id/receive` | `inventory.transfer` | Receive transfer |
| POST | `/api/v1/inventory/stock-transfer/:id/complete` | `inventory.transfer` | Complete transfer |
| POST | `/api/v1/inventory/stock-adjustment` | `inventory.adjust` | Adjust stock levels |
| POST | `/api/v1/inventory/reserve` | `inventory.receive` | Reserve stock |
| POST | `/api/v1/inventory/release` | `inventory.adjust` | Release reservation |
| POST | `/api/v1/inventory/damaged` | `inventory.adjust` | Mark stock as damaged |
| POST | `/api/v1/inventory/returned` | `inventory.receive` | Return stock to sellable |
| GET | `/api/v1/inventory/movements` | `inventory.view` | List stock movements |
| GET | `/api/v1/inventory/low-stock` | `inventory.view` | List low stock items |

---

## 10. Config Keys

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `stock.policy` | string | `"on_order"` | When to reserve stock: `on_order` or `on_payment` |
| `stock.allowNegative` | boolean | `false` | Allow negative stock levels |
| `stock.lowStockThreshold` | number | `5` | Low stock alert threshold |
| `approval.stock.L1_PERCENT` | number | `10` | Warehouse manager adjustment limit (%) |
| `approval.stock.L2_PERCENT` | number | `25` | Branch manager adjustment limit (%) |
| `approval.stock.L2_PERCENT` | number | `25` | Branch manager adjustment limit (%) |
| `escalation.stock.HOURS` | number | `24` | Hours before stock adjustment escalates |

**Defaults are DOCUMENTATION ONLY — real values live in `SystemSetting`.**

---

## 11. Business Rules Summary

1. **All inventory changes go through `StockMovement`** - No direct inventory updates
2. **Only ACCEPTED qty increases sellable stock** - Damaged/rejected stock is tracked separately
3. **No negative stock** - Unless `config.stock.allowNegative` is `true`
4. **Idempotent operations** - All stock operations support idempotency keys
5. **Company-scoped** - Inventory is scoped to company/warehouse
6. **Batch tracking** - Batch/serial/expiry tracking supported
