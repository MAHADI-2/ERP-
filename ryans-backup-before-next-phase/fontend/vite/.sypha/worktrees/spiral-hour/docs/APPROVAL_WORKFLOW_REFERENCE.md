# APPROVAL WORKFLOW REFERENCE

**Project:** DineFlow_Ryans_Backend (MERN e-commerce, single-company multi-branch Retail ERP)
**Report date:** 2026-11-18

## Overview

Configurable approval workflows enforce segregation of duties and threshold-based approvals. All approval thresholds are stored in `SystemSetting` per company and are never hardcoded in business logic.

## Approval Threshold Configuration

**File:** `src/utils/systemSettings.js`

All approval keys are seeded per company via `ensureDefaultSettings(companyId)`.

| Setting Key | Type | Default | Description |
|-------------|------|---------|-------------|
| `approval.purchase.L1_MAX` | number | 100,000 | Branch manager can approve purchase requests up to this amount |
| `approval.purchase.L2_MAX` | number | 500,000 | Business owner approval required above L1_MAX |
| `approval.refund.L1_MAX` | number | 50,000 | Branch manager can approve refunds up to this amount |
| `approval.refund.L2_MAX` | number | 200,000 | Accountant/owner approval required above L1_MAX |
| `approval.stock.L1_PERCENT` | number | 10 | Warehouse manager can adjust stock up to this % of balance |
| `approval.stock.L2_PERCENT` | number | 25 | Branch manager approval required above L1_PERCENT |
| `approval.campaign.L1_DISCOUNT` | number | 20 | Branch manager can approve campaigns up to this discount % |
| `approval.expense.L1_MAX` | number | 25,000 | Branch manager can approve expenses up to this amount |
| `approval.expense.L2_MAX` | number | 100,000 | Accountant approval required above L1_MAX |

## Approval Workflows

### 1. Purchase Request Approval

| Threshold | Approver | Permission |
|-----------|----------|------------|
| ≤ L1_MAX (100,000) | Branch Manager | `purchase.approve` |
| > L1_MAX to L2_MAX (500,000) | Business Owner | `purchase.approve` |
| > L2_MAX | Business Owner | `purchase.approve` |

**Segregation:** Requester ≠ Approver

### 2. Purchase Order Approval

| Threshold | Approver | Permission |
|-----------|----------|------------|
| ≤ L1_MAX (100,000) | Branch Manager | `purchase.approve` |
| > L1_MAX to L2_MAX (500,000) | Business Owner | `purchase.approve` |
| > L2_MAX | Business Owner | `purchase.approve` |

**Segregation:** PO creator ≠ PO approver

### 3. Refund Approval

| Threshold | Approver | Permission |
|-----------|----------|------------|
| ≤ L1_MAX (50,000) | Branch Manager | `refund.approve` |
| > L1_MAX to L2_MAX (200,000) | Accountant / Business Owner | `refund.approve` |
| > L2_MAX | Business Owner | `refund.approve` |

**Segregation:** Refund requester ≠ Refund approver ≠ Refund executor (Accountant executes payout)

### 4. Stock Adjustment Approval

| Threshold | Approver | Permission |
|-----------|----------|------------|
| ≤ L1_PERCENT (10%) | Warehouse Manager | Inventory adjustment |
| > L1_PERCENT to L2_PERCENT (25%) | Branch Manager | Inventory adjustment |
| > L2_PERCENT | Branch Manager / Business Owner | Inventory adjustment |

**Segregation:** Adjustment requester ≠ Adjustment approver

### 5. Campaign Discount Approval

| Threshold | Approver | Permission |
|-----------|----------|------------|
| ≤ L1_DISCOUNT (20%) | Branch Manager | `campaign.approve` |
| > L1_DISCOUNT | Business Owner | `campaign.approve` |

### 6. Expense Approval

| Threshold | Approver | Permission |
|-----------|----------|------------|
| ≤ L1_MAX (25,000) | Branch Manager | Expense approval |
| > L1_MAX to L2_MAX (100,000) | Accountant | Expense approval |
| > L2_MAX | Accountant / Business Owner | Expense approval |

**Segregation:** Expense requester ≠ Expense approver

### 7. Supplier Invoice Approval (Three-Way Match)

When three-way matching detects variances beyond tolerance:
- Invoice status: `pending-approval`
- Approver: Accountant / Business Owner
- Permission: `supplier.manage`

**Segregation:** Invoice creator ≠ Invoice approver ≠ Payment executor

## Segregation of Duties Rules

| Rule | Description | Enforcement |
|------|-------------|-------------|
| Requester ≠ Approver | Employee who creates a transaction cannot approve it | Service-layer check |
| Approver ≠ Executor | Employee who approves cannot execute payout | Role-based permission separation |
| COD Collector ≠ Reconciler | Delivery Coordinator collects COD, Accountant reconciles | Role-based permission separation |
| No blanket bypass | SUPER_ADMIN and BUSINESS_OWNER must hold permissions explicitly | Permission registry (no hardcoded bypass) |

## Permission-Based Approval

All approval routes use `requirePermission()` instead of role-based checks:

| Endpoint | Permission | Roles with Permission |
|----------|------------|----------------------|
| `POST /purchase-requests/:id/approve` | `purchase.approve` | branch-manager, business-owner, admin, operations-manager |
| `POST /purchase-orders/:id/approve` | `purchase.approve` | branch-manager, business-owner, admin, operations-manager, procurement-manager |
| `POST /refunds/:id/approve` | `refund.approve` | branch-manager, business-owner, accountant, admin |
| `POST /refunds/:id/complete` | `refund.complete` | accountant, admin |
| `POST /cod-settlements/:id/verify` | `cod.settle` | accountant, admin, operations-manager |
| `POST /supplier-invoices/:id/approve` | `supplier.manage` | accountant, admin, procurement-manager |

**SUPER_ADMIN ("admin")** holds every permission explicitly in the registry — no blanket bypass.

## Audit Trail

Every approval, rejection, and cancellation records:
- Actor and actor name
- Previous status
- New status
- Approval/rejection reason or note
- Timestamp
- Related entity and entity ID
- Approval threshold check (amount vs L1/L2)

## API Endpoints

| Endpoint | Method | Permission | Description |
|----------|--------|------------|-------------|
| `/api/v1/purchase-requests/:id/approve` | POST | `purchase.approve` | Approve purchase request |
| `/api/v1/purchase-requests/:id/reject` | POST | `purchase.approve` | Reject purchase request |
| `/api/v1/purchase-orders/:id/approve` | POST | `purchase.approve` | Approve purchase order |
| `/api/v1/purchase-orders/:id/reject` | POST | `purchase.approve` | Reject purchase order |
| `/api/v1/refunds/:id/approve` | POST | `refund.approve` | Approve refund |
| `/api/v1/refunds/:id/reject` | POST | `refund.approve` | Reject refund |
| `/api/v1/refunds/:id/process` | POST | `refund.approve` | Start refund processing |
| `/api/v1/refunds/:id/complete` | POST | `refund.complete` | Complete refund payout |
| `/api/v1/refunds/:id/fail` | POST | `refund.complete` | Mark refund as failed |
| `/api/v1/cod-settlements/:id/verify` | POST | `cod.settle` | Verify COD settlement |
| `/api/v1/supplier-invoices/:id/approve` | POST | `supplier.manage` | Approve supplier invoice |
| `/api/v1/supplier-invoices/:id/reject` | POST | `supplier.manage` | Reject supplier invoice |

## Test Coverage

**File:** `test/rbac-regression.test.js` — Tests verify:
- Branch manager can approve purchase requests under L1_MAX
- Business owner can approve above L1_MAX
- Accountant can approve refunds
- Warehouse operator cannot approve (denied)
- Customer cannot approve (denied)
- Approval thresholds enforced through SystemSetting
