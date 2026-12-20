# PROCUREMENT_RULES.md

**Version:** v1.0 (Phase 4)
**Status:** Single Source of Truth — Procurement Rules
**Business Model:** Single-Company Multi-Branch ERP + E-commerce (NOT marketplace)
**Last Updated:** 2026-11-16

---

## 1. Overview

Procurement management covers the full purchase lifecycle from Purchase Request (PR) through Purchase Order (PO), Goods Receiving, Supplier Invoice, and Supplier Payment. All approval thresholds are config-driven via `SystemSetting` — **no hardcoded amounts**.

---

## 2. Supplier Management

### Supplier Model (`src/model/Supplier.js`)

| Field | Type | Description |
|-------|------|-------------|
| `name` | String (required) | Supplier display name |
| `companyName` | String (required) | Legal company name |
| `contactPerson` | String | Contact person |
| `phone` | String (required) | Phone number |
| `email` | String (unique) | Email address |
| `businessAddress` | String | Physical address |
| `businessId` | String | Tax ID / TIN / VAT |
| `paymentTerms` | String | e.g. "Net 30" |
| `creditLimit` | Number (min 0) | Credit limit |
| `openingBalance` | Number (min 0) | Opening balance |
| `status` | Enum | active / inactive / suspended / blacklisted |
| `division`, `district`, `upazila` | ObjectId | Regional assignment |
| `warehouse` | ObjectId | Preferred warehouse |

### Supplier Outstanding Balance

Calculated as: `openingBalance + totalPurchased + totalInvoiced - totalPaid`

- `totalPurchased`: Sum of PO totals for approved/sent/received POs
- `totalInvoiced`: Sum of outstanding amounts from sent/partially-paid invoices
- `totalPaid`: Sum of supplier payments

---

## 3. Purchase Request (PR) Lifecycle

### States

| State | Description |
|-------|-------------|
| `draft` | Initial state, created by employee |
| `submitted` | Submitted for approval |
| `approved` | Approved, ready for PO creation |
| `rejected` | Rejected, cannot proceed |

### Steps

| Step | Role | Action | Permission | Config Check |
|------|------|--------|------------|--------------|
| 1 | PROCUREMENT_MANAGER / BRANCH_MANAGER | Create PR (draft) | `purchase.create` | None |
| 2 | PROCUREMENT_MANAGER / BRANCH_MANAGER | Submit PR | `purchase.create` | None |
| 3 | BRANCH_MANAGER / BUSINESS_OWNER | Approve PR | `purchase.approve` | `approval.purchase.L1_MAX` |
| 4 | BRANCH_MANAGER / BUSINESS_OWNER | Reject PR | `purchase.approve` | None |

### Approval Rules

- **BRANCH_MANAGER**: Can approve PRs where total expected amount ≤ `config.approval.purchase.L1_MAX`
- **BUSINESS_OWNER**: Can approve PRs above `config.approval.purchase.L1_MAX`
- **SUPER_ADMIN** (`admin`): Full bypass via explicit permission in matrix

If PR total > `config.approval.purchase.L1_MAX` and the approver is not BUSINESS_OWNER, the action is rejected with 403.

---

## 4. Purchase Order (PO) Lifecycle

### States

| State | Description |
|-------|-------------|
| `draft` | Initial state, created from approved PR or direct |
| `pending-approval` | Submitted for approval |
| `approved` | Approved, ready to send |
| `sent-to-supplier` | Sent to supplier |
| `partially-received` | Partial delivery received |
| `fully-received` | Complete delivery received |
| `cancelled` | Cancelled |

### Steps

| Step | Role | Action | Permission |
|------|------|--------|------------|
| 1 | PROCUREMENT_MANAGER / BRANCH_MANAGER | Create PO (draft) | `purchase.create` |
| 2 | PROCUREMENT_MANAGER / BRANCH_MANAGER | Submit PO | `purchase.create` |
| 3 | BRANCH_MANAGER / BUSINESS_OWNER | Approve PO | `purchase.approve` |
| 4 | PROCUREMENT_MANAGER | Send PO to supplier | `purchase.send` |
| 5 | WAREHOUSE_OPERATOR / WAREHOUSE_MANAGER | Receive stock (partial/full) | `purchase.create` |
| 6 | PROCUREMENT_MANAGER / BRANCH_MANAGER | Cancel PO | `purchase.create` |

### Approval Rules

- **BRANCH_MANAGER**: Can approve POs where total amount ≤ `config.approval.purchase.L1_MAX`
- **BUSINESS_OWNER**: Can approve POs above `config.approval.purchase.L1_MAX`
- If PO total > `config.approval.purchase.L1_MAX` and the approver is not BUSINESS_OWNER, rejected with 403

### Idempotency

Each PO creation accepts an optional `idempotencyKey`. If a PO with the same key already exists, the second creation is rejected with 409. This prevents duplicate PO processing.

### Stock Rule

**PO creation does NOT increase stock.** Stock is only increased via Goods Receiving Note (GRN) in Phase 5 or via PO receive receipt (which updates `receivedQuantity` but does not increase physical stock until GRN).

---

## 5. PO Receive Receipt (Partial Delivery)

### Endpoint

`POST /api/v1/purchase-orders/:id/receive` — Permission: `purchase.create`

### Behavior

- Accepts `items: [{ product, productVariant, receivedQuantity }]`
- Validates that received quantity ≤ remaining ordered quantity
- Updates `receivedQuantity` per item
- Transitions status:
  - All items fully received → `fully-received`
  - At least one item partially received → `partially-received`
- Idempotent per item (re-receiving adds to existing received quantity)

---

## 6. Supplier Invoice & Balance

### Invoice Model (`src/model/SupplierInvoice.js`)

| Field | Type | Description |
|-------|------|-------------|
| `invoiceNumber` | String (unique) | Auto-generated invoice number |
| `supplier` | ObjectId | Supplier reference |
| `purchaseOrder` | ObjectId | Related PO (optional) |
| `items` | Array | Invoice line items |
| `subtotal` | Number | Item subtotal |
| `tax` | Number | Tax amount |
| `discount` | Number | Discount amount |
| `shippingCost` | Number | Shipping cost |
| `totalAmount` | Number | Total invoice amount |
| `amountPaid` | Number | Amount paid (default 0) |
| `amountOutstanding` | Number | Outstanding balance |
| `status` | Enum | draft / sent / paid / partially-paid / cancelled |
| `currency` | String | Default "BDT" |
| `paymentTerms` | String | Payment terms |

### Supplier Payment

Recorded via `POST /api/v1/suppliers/:id/payments` — Permission: `supplier.manage`

### Outstanding Balance Calculation

```
outstanding = openingBalance + totalPurchased + totalInvoiced - totalPaid
```

- `totalPurchased`: PO totals for approved/sent/received POs
- `totalInvoiced`: Sum of `amountOutstanding` from sent/partially-paid invoices
- `totalPaid`: Sum of supplier payments

---

## 7. Supplier Product Catalog

### Model (`src/model/SupplierProductCatalog.js`)

| Field | Type | Description |
|-------|------|-------------|
| `supplier` | ObjectId | Supplier reference |
| `catalogName` | String | Catalog name |
| `items[]` | Array | Supplier product items |
| `isActive` | Boolean | Catalog active status |

### Supplier Product Item

| Field | Type | Description |
|-------|------|-------------|
| `product` | ObjectId | Product reference |
| `productVariant` | ObjectId | Product variant reference |
| `supplierSku` | String | Supplier's SKU |
| `costPrice` | Number | Cost price from supplier |
| `currency` | String | Default "BDT" |
| `leadTimeDays` | Number | Lead time in days |
| `minimumOrderQuantity` | Number | MOQ |
| `isPreferred` | Boolean | Preferred supplier flag |

---

## 8. Config Keys

| Key | Type | Default | Description |
|-----|------|---------|-------------|
| `approval.purchase.L1_MAX` | number | 100000 | Branch manager approval limit (base currency) |
| `approval.purchase.L2_MAX` | number | 500000 | Business owner approval limit (base currency) |
| `escalation.purchase.HOURS` | number | 24 | Hours before escalation |

**Defaults are DOCUMENTATION ONLY — real values live in `SystemSetting`.**

---

## 9. API Endpoints

### Suppliers
| Method | Path | Permission |
|--------|------|------------|
| GET | `/api/v1/suppliers` | `supplier.view` |
| GET | `/api/v1/suppliers/:id` | `supplier.view` |
| POST | `/api/v1/suppliers` | `supplier.manage` |
| PUT | `/api/v1/suppliers/:id` | `supplier.manage` |
| DELETE | `/api/v1/suppliers/:id` | `supplier.manage` |
| GET | `/api/v1/suppliers/:id/purchase-history` | `supplier.view` |
| POST | `/api/v1/suppliers/:id/payments` | `supplier.manage` |
| GET | `/api/v1/suppliers/:id/outstanding` | `supplier.view` |

### Purchase Requests
| Method | Path | Permission |
|--------|------|------------|
| GET | `/api/v1/purchase-requests` | `purchase.view` |
| GET | `/api/v1/purchase-requests/:id` | `purchase.view` |
| POST | `/api/v1/purchase-requests` | `purchase.create` |
| POST | `/api/v1/purchase-requests/:id/submit` | `purchase.create` |
| POST | `/api/v1/purchase-requests/:id/approve` | `purchase.approve` |
| POST | `/api/v1/purchase-requests/:id/reject` | `purchase.approve` |
| DELETE | `/api/v1/purchase-requests/:id` | `purchase.create` |

### Purchase Orders
| Method | Path | Permission |
|--------|------|------------|
| GET | `/api/v1/purchase-orders` | `purchase.view` |
| GET | `/api/v1/purchase-orders/:id` | `purchase.view` |
| POST | `/api/v1/purchase-orders` | `purchase.create` |
| POST | `/api/v1/purchase-orders/:id/submit` | `purchase.create` |
| POST | `/api/v1/purchase-orders/:id/approve` | `purchase.approve` |
| POST | `/api/v1/purchase-orders/:id/reject` | `purchase.approve` |
| POST | `/api/v1/purchase-orders/:id/send` | `purchase.send` |
| POST | `/api/v1/purchase-orders/:id/receive` | `purchase.create` |
| POST | `/api/v1/purchase-orders/:id/cancel` | `purchase.create` |
| DELETE | `/api/v1/purchase-orders/:id` | `purchase.create` |
| GET | `/api/v1/purchase-orders/analytics` | `purchase.view` |
| GET | `/api/v1/purchase-orders/:id/pdf` | `purchase.view` |

### Supplier Invoices
| Method | Path | Permission |
|--------|------|------------|
| GET | `/api/v1/supplier-invoices` | `purchase.view` |
| GET | `/api/v1/supplier-invoices/:id` | `purchase.view` |
| POST | `/api/v1/supplier-invoices` | `supplier.manage` |
| PUT | `/api/v1/supplier-invoices/:id` | `supplier.manage` |
| DELETE | `/api/v1/supplier-invoices/:id` | `supplier.manage` |
| POST | `/api/v1/supplier-invoices/:id/payment` | `supplier.manage` |
| GET | `/api/v1/supplier-invoices/summary` | `purchase.view` |

---

## 10. Business Rules

1. **PO does NOT directly increase stock.** Stock is managed via GRN (Phase 5) or PO receive receipt.
2. **Duplicate PO processing is blocked.** Idempotency key prevents duplicate submissions.
3. **Supplier liabilities connect to finance.** Outstanding balance tracks purchases, invoices, and payments.
4. **All approval thresholds are config keys.** No hardcoded amounts in logic.
5. **PR must be approved before PO creation.** PO from unapproved PR is rejected with 400.
6. **Products are company-wide.** Not branch-scoped, per business model.
