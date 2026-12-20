# TASK HANDOFF REFERENCE

**Project:** DineFlow_Ryans_Backend (MERN e-commerce, single-company multi-branch Retail ERP)
**Report date:** 2026-11-18

## Overview

The task handoff system ensures that no workflow step is orphaned. When an employee completes an operational step, the next responsible employee or team receives a task with full context, due date, and notification. Every task is tracked with status history and audit records.

## EmployeeTask Model

**File:** `src/model/EmployeeTask.js`

### Fields

| Field | Type | Description |
|-------|------|-------------|
| taskNumber | String (unique) | Auto-generated task identifier (TASK-000001) |
| title | String | Task title |
| description | String | Task description |
| taskType | String | Type of task (see types below) |
| assignedTo | ObjectId (User) | Employee assigned to the task |
| assignedToName | String | Assignee display name |
| assignedToRole | String | Assignee role |
| assignedBy | ObjectId (User) | Employee who created the task |
| assignedByName | String | Assignor display name |
| company | ObjectId (Company) | Company scope |
| branch | ObjectId (Branch) | Branch scope |
| warehouse | ObjectId (Warehouse) | Warehouse scope |
| region | ObjectId (Division) | Regional scope |
| priority | String | low / medium / high / urgent |
| status | String | pending / assigned / in-progress / completed / rejected / cancelled / escalated |
| dueDate | Date | Task due date |
| completedAt | Date | Completion timestamp |
| completedBy | ObjectId (User) | Employee who completed |
| completedByName | String | Completer display name |
| rejectionReason | String | Reason if rejected |
| relatedEntity | String | Entity type (e.g. "PurchaseOrder", "GRN", "Refund") |
| relatedEntityId | ObjectId | Related entity ID |
| relatedEntityNumber | String | Related entity number (e.g. PO-000001) |
| nextAction | String | Description of next required action |
| requiresApproval | Boolean | Whether task needs approval |
| approvalThreshold | Number | Approval threshold amount |
| idempotencyKey | String (unique) | Prevents duplicate task creation |
| notificationSent | Boolean | Whether notification was sent |
| notificationSentAt | Date | Notification timestamp |
| history | Array | Status transition history |
| notes | String | Additional notes |

### Task Types

| Task Type | Description | Typical Assignee |
|-----------|-------------|-----------------|
| purchase-request-review | Review purchase request for approval | Branch Manager |
| purchase-order-approval | Approve purchase order | Branch Manager / Business Owner |
| grn-receiving | Receive goods and create GRN | Warehouse Operator |
| grn-quality-inspection | Inspect received goods quality | Warehouse Manager |
| stock-adjustment-approval | Approve stock adjustment | Warehouse Manager / Branch Manager |
| stock-transfer-approval | Approve stock transfer | Warehouse Manager |
| order-picking | Pick items for order | Warehouse Operator |
| order-packing | Pack items for order | Warehouse Operator |
| shipment-assignment | Assign courier to shipment | Delivery Coordinator |
| cod-settlement-reconciliation | Reconcile COD settlement | Accountant |
| refund-approval | Approve refund request | Branch Manager / Business Owner |
| refund-execution | Execute refund payout | Accountant |
| return-inspection | Inspect returned goods | Warehouse Operator |
| return-resolution | Determine return disposition | Warehouse Manager |
| supplier-invoice-matching | Review 3-way matching variances | Accountant |
| supplier-payment | Process supplier payment | Accountant |
| expense-approval | Approve expense | Branch Manager / Accountant |
| campaign-approval | Approve marketing campaign | Business Owner |
| support-ticket-assignment | Assign support ticket | Customer Support Agent |
| delivery-exception | Handle delivery exception | Delivery Coordinator |
| manual | Manual task | Any |
| other | Other task | Any |

## Task Service

**File:** `src/EmployeeTaskService&controller/employeeTaskService.js`

### Operations

| Operation | Description | Authorization |
|-----------|-------------|---------------|
| listTasks | List tasks with filtering and pagination | Employee (scoped to assigned warehouses) |
| getTask | Get task detail by ID | Employee (scoped to assigned warehouses) |
| createTask | Create a new task with notification | Employee (with warehouse scope validation) |
| updateTaskStatus | Transition task status | Assignee, Assigner, or Admin |
| assignTask | Reassign task to another employee | Assigner, Admin, or Business Owner |
| deleteTask | Delete a task | Admin only |
| getTaskStats | Get task statistics by status and type | Employee (scoped) |

### Status Transitions

```
pending    → assigned, cancelled
assigned   → in-progress, rejected, cancelled
in-progress → completed, rejected, cancelled, escalated
completed  → (terminal)
rejected   → (terminal)
cancelled  → (terminal)
escalated  → in-progress, completed, cancelled
```

### Data Scope

- **SUPER_ADMIN:** All tasks (company-wide)
- **BUSINESS_OWNER:** All tasks (company-wide)
- **Other roles:** Only tasks within assigned warehouse(s)

### Idempotency

Tasks created with an `idempotencyKey` return the existing task if one already exists with the same key, preventing duplicate task creation for the same workflow step.

## API Endpoints

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/v1/tasks` | GET | List tasks (with query filtering) |
| `/api/v1/tasks` | POST | Create new task |
| `/api/v1/tasks/stats` | GET | Task statistics |
| `/api/v1/tasks/:id` | GET | Get task detail |
| `/api/v1/tasks/:id/status` | PATCH | Transition task status |
| `/api/v1/tasks/:id/assign` | PATCH | Reassign task |
| `/api/v1/tasks/:id` | DELETE | Delete task (admin) |

## Notification Integration

Every task assignment sends an in-app notification to the assignee. Every task completion/rejection notifies the assigner. Notifications include:
- Task title and type
- Related entity and number
- Next action required
- Due date
- Link to task detail page

## Workflow Handoff Examples

| Workflow Step | Completing Role | Next Task | Next Role |
|--------------|----------------|-----------|-----------|
| Purchase request approved | Branch Manager | Purchase order creation | Procurement Manager |
| PO approved | Branch Manager | PO sending / GRN receiving | Procurement Manager / Warehouse Operator |
| GRN completed | Warehouse Operator | Quality inspection | Warehouse Manager |
| Quality inspection passed | Warehouse Manager | Supplier invoice creation | Procurement Manager |
| Supplier invoice created (matched) | Procurement Manager | Payment recording | Accountant |
| Supplier invoice created (mismatch) | Procurement Manager | 3-way matching review | Accountant |
| Order confirmed | Sales Rep | Picking | Warehouse Operator |
| Order packed | Warehouse Operator | Shipment creation | Delivery Coordinator |
| Shipment delivered | Delivery Coordinator | COD collection recording | Delivery Coordinator |
| COD collected | Delivery Coordinator | COD reconciliation | Accountant |
| Return approved | Branch Manager | Refund request | Customer Support Agent |
| Refund approved | Branch Manager | Refund execution | Accountant |

## Test Coverage

**File:** `test/task-handoff.test.js` — 8 tests covering:
- Task creation with all fields
- Task listing and stats
- Task status transitions (pending → assigned → in-progress → completed)
- Invalid transition rejection
- Idempotency key prevents duplicate creation
- Notification on task creation and completion
