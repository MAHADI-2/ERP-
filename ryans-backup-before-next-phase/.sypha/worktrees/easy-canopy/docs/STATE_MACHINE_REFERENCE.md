# STATE MACHINE REFERENCE

**Project:** DineFlow_Ryans_Backend (MERN e-commerce, single-company multi-branch Retail ERP)
**Report date:** 2026-11-18

## Overview

This document defines all state machines in the enterprise ERP, including valid statuses, allowed transitions, authorized actors, and validation rules. All transitions are validated at the backend service layer with transition history preserved.

---

## 1. Customer Order Status Machine

**Model:** `Order`  
**Field:** `orderStatus`  
**History:** `OrderStatusHistory` collection + `statusHistory` array

### Valid Statuses

| Status | Description | Terminal |
|--------|-------------|----------|
| pending | Order placed, awaiting confirmation | No |
| confirmed | Order confirmed | No |
| processing | Order being processed | No |
| picking | Items being picked | No |
| packed | Items packed | No |
| ready-for-dispatch | Ready for handover to delivery | No |
| shipped | Shipped to customer | No |
| out-for-delivery | Out for delivery | No |
| delivered | Delivered to customer | Yes |
| failed-delivery | Delivery failed | No (retryable) |
| cancelled | Order cancelled | Yes |
| returned | Order returned | Yes |
| refunded | Order refunded | Yes |

### Allowed Transitions

```
pending    → confirmed, processing
confirmed  → processing, picking
processing → picking, packed
picking    → packed
packed     → ready-for-dispatch, shipped
ready-for-dispatch → shipped, out-for-delivery
shipped    → out-for-delivery, delivered
out-for-delivery → delivered, failed-delivery
failed-delivery → out-for-delivery, delivered, cancelled
```

### Transition Rules

- Cancelled orders release reserved stock back to inventory
- Delivered orders start the return window (configurable, default 7 days)
- Revenue recognized on delivery for paid (non-COD) orders; COD revenue recognized on settlement verification
- Every transition recorded with actor, note, and timestamp
- Invalid transitions rejected with 400 status

---

## 2. Purchase Request Status Machine

**Model:** `PurchaseRequest`  
**Field:** `status`

### Valid Statuses

draft, submitted, approved, rejected, cancelled, completed

### Allowed Transitions

```
draft    → submitted, cancelled
submitted → approved, rejected
approved  → completed, cancelled
rejected  → (terminal)
cancelled → (terminal)
completed → (terminal)
```

### Authorized Actors

- Submit: Warehouse Manager (requester)
- Approve: Branch Manager (up to L1 threshold), Business Owner (above L1)
- Reject: Same as approve

---

## 3. Purchase Order Status Machine

**Model:** `PurchaseOrder`  
**Field:** `status`

### Valid Statuses

draft, submitted, approved, sent-to-supplier, partially-received, fully-received, cancelled

### Allowed Transitions

```
draft              → submitted, cancelled
submitted          → approved, cancelled
approved           → sent-to-supplier, cancelled
sent-to-supplier   → partially-received, fully-received, cancelled
partially-received → fully-received, cancelled
fully-received     → (terminal)
cancelled          → (terminal)
```

### Authorized Actors

- Create: Procurement Manager
- Submit: Procurement Manager
- Approve: Branch Manager / Business Owner (based on approval thresholds)
- Send: Procurement Manager
- Receive: Warehouse Operator (via GRN)

---

## 4. Goods Received Note (GRN) Status Machine

**Model:** `GoodsReceivedNote`  
**Field:** `status`

### Valid Statuses

draft, received, pending-quality-inspection, quality-passed, quality-failed, completed, cancelled

### Allowed Transitions

```
draft                    → received, cancelled
received                 → pending-quality-inspection, cancelled
pending-quality-inspection → quality-passed, quality-failed, cancelled
quality-passed           → completed, cancelled
quality-failed           → completed (with disposition), cancelled
completed                → (terminal)
cancelled                → (terminal)
```

### Authorized Actors

- Create: Warehouse Operator
- Quality inspection: Warehouse Manager
- Complete: Warehouse Manager

---

## 5. Supplier Invoice Status Machine

**Model:** `SupplierInvoice`  
**Field:** `status`

### Valid Statuses

draft, pending-approval, approved, partially-paid, paid, rejected, cancelled

### Allowed Transitions

```
draft         → pending-approval, cancelled
pending-approval → approved, rejected
approved      → partially-paid, paid, cancelled
partially-paid → paid, cancelled
paid          → (terminal)
rejected      → (terminal)
cancelled     → (terminal)
```

### Authorized Actors

- Create: Procurement Manager
- Approve: Accountant / Business Owner (for mismatched invoices)
- Reject: Accountant / Business Owner
- Record payment: Accountant

**Three-Way Matching:** Invoices with matching variances beyond tolerance require approval (`pending-approval`) before payment.

---

## 6. Supplier Payment Status Machine

**Model:** `SupplierPayment`  
**Field:** `status`

### Valid Statuses

pending, verified, completed, failed, cancelled

---

## 7. Inventory Transfer Status Machine

**Model:** `StockTransfer`  
**Field:** `status`

### Valid Statuses

draft, pending-approval, approved, in-transit, received, completed, cancelled, rejected

### Allowed Transitions

```
draft          → pending-approval, cancelled
pending-approval → approved, rejected
approved       → in-transit, cancelled
in-transit     → received, cancelled
received       → completed, cancelled
completed      → (terminal)
rejected       → (terminal)
cancelled      → (terminal)
```

### Authorized Actors

- Create: Warehouse Manager
- Approve: Branch Manager / Business Owner
- Execute: Warehouse Operator

---

## 8. Inventory Adjustment Status Machine

**Model:** `InventoryAdjustment`  
**Field:** `status`

### Valid Statuses

draft, pending-approval, approved, completed, rejected, cancelled

### Allowed Transitions

```
draft          → pending-approval, cancelled
pending-approval → approved, rejected
approved       → completed, cancelled
completed      → (terminal)
rejected       → (terminal)
cancelled      → (terminal)
```

### Approval Thresholds (from SystemSetting)

- `approval.stock.L1_PERCENT` (default 10%): Warehouse Manager can approve
- `approval.stock.L2_PERCENT` (default 25%): Branch Manager approval required

---

## 9. Customer Return Status Machine

**Model:** `Return`  
**Field:** `status`

### Valid Statuses

requested, under-review, approved, pickup-scheduled, received, quality-inspection, resolved, closed, rejected

### Allowed Transitions

```
requested        → under-review, rejected
under-review     → approved, rejected
approved         → pickup-scheduled, rejected
pickup-scheduled → received, cancelled
received         → quality-inspection, cancelled
quality-inspection → resolved, cancelled
resolved         → closed
closed           → (terminal)
rejected         → (terminal)
cancelled        → (terminal)
```

### Authorized Actors

- Create: Customer / Customer Support Agent
- Review: Customer Support Agent
- Approve: Branch Manager
- Receive/Inspect: Warehouse Operator
- Resolve: Warehouse Manager

---

## 10. Refund Status Machine

**Model:** `Refund`  
**Field:** `status`

### Valid Statuses

requested, approved, processing, completed, rejected, failed, cancelled

### Allowed Transitions

```
requested   → approved, rejected
approved    → processing, rejected
processing  → completed, failed, rejected
completed   → (terminal)
rejected    → (terminal)
failed      → (terminal)
cancelled   → (terminal)
```

### Authorized Actors

- Request: Customer Support Agent
- Approve: Branch Manager (up to L1), Business Owner / Accountant (above L1)
- Process: Accountant
- Complete: Accountant (manual refund, no gateway simulation)

**Segregation of Duties:** Requester ≠ Approver ≠ Executor. Support agents request but cannot execute payouts.

---

## 11. Employee Task Status Machine

**Model:** `EmployeeTask`  
**Field:** `status`

### Valid Statuses

pending, assigned, in-progress, completed, rejected, cancelled, escalated

### Allowed Transitions

```
pending    → assigned, cancelled
assigned   → in-progress, rejected, cancelled
in-progress → completed, rejected, cancelled, escalated
completed  → (terminal)
rejected   → (terminal)
cancelled  → (terminal)
escalated  → in-progress, completed, cancelled
```

### Authorized Actors

- Create: Any employee with task creation permission
- Assign: Assigner, Admin, Business Owner
- Transition: Assignee, Assigner, Admin
- Complete: Assignee

### Idempotency

Tasks created with an `idempotencyKey` prevent duplicate creation for the same entity/step.

---

## 12. COD Settlement Status Machine

**Model:** `CodSettlement`  
**Field:** `status`

### Valid Statuses

pending, settled, disputed, cancelled

### Allowed Transitions

```
pending   → settled, disputed, cancelled
settled   → (terminal)
disputed  → settled, cancelled (with force)
cancelled → (terminal)
```

### Workflow

1. Create: Delivery Coordinator / Accountant (status: pending, settledAmount: 0)
2. Record remittance: Accountant (sets settledAmount)
3. Verify: Accountant (status: settled, creates financial transaction)

**Segregation:** COD collector ≠ Financial reconciler.

---

## 13. Support Ticket Status Machine

**Model:** `SupportTicket`  
**Field:** `status`

### Valid Statuses

open, pending, in-progress, resolved, closed, escalated

---

## 14. Expense Status Machine

**Model:** `Expense`  
**Field:** `status`

### Valid Statuses

draft, submitted, approved, paid, rejected, cancelled, voided

### Approval Thresholds

- `approval.expense.L1_MAX` (default 25,000): Branch Manager
- `approval.expense.L2_MAX` (default 100,000): Accountant

---

## Transition Validation

All state transitions are validated at the backend service layer:

1. **Status validation:** Target status must be in allowed transitions for current status
2. **Authorization:** Actor must have permission to perform the transition
3. **Data scope:** Actor must have access to the entity's company/branch/warehouse
4. **History recording:** Every transition appended with actor, note, timestamp
5. **Idempotency:** Sensitive operations protected by idempotency keys

---

## Audit Trail

Every state transition records:
- Previous status
- New status
- Actor (employee who performed transition)
- Actor name
- Timestamp
- Optional note/reason
- Related entity and entity ID
