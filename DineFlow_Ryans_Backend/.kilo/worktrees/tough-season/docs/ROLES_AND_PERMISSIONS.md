# Roles and Permissions

## Reporting hierarchy

Employees have an optional `reportsTo` user reference and a `team` label. New records get a role-based team label; the manager relationship is validated against the manager-role map in `src/utils/employeeHierarchy.js`. The standard chain is:

- Super Admin → Business Owner
- Business Owner → Branch Manager
- Branch Manager → Operations Manager and Warehouse Manager
- Warehouse Manager → Warehouse Operator
- Branch Manager → Sales Representative

Operations Manager, Customer Support Agent, and Delivery Coordinator are branch-level or operations-reporting roles according to the configured remaining-role policy; Product Manager and Delivery Coordinator changes require explicit approval and are not changed by this verification.
Reporting manager and employee must share their company and, when both are branch-assigned, their branch. Super Admin and Business Owner may act as global managers where the implementation explicitly permits it. Self-reporting and hierarchy cycles are rejected.

The remaining legacy/ambiguous employee-manager relationships have not been backfilled. Employees with no manager are surfaced in the Employees page so an Owner or Super Admin can set each relationship manually. Do not apply a hierarchy backfill to these records.

Branch Managers can invite permitted direct-report roles and edit their direct reports' profile/team details. Operations and warehouse managers may assign work only to employees within their reporting tree; employee assignment and task record scope are checked by backend services. Business Owners are scoped to their company and Super Admin has global scope.

## Work permissions

- `work.assign`: create and bulk-assign tasks; set priority and cancel.
- `work.reassign`: reassign an existing task.
- `work.escalate`: escalate an assigned task to the acting employee's configured manager.
- `team.view`: view team progress, blocked work, and overdue tasks.
- `team.remind`: send a reminder to the assignee.
- `team.manage`: edit direct reports through employee management.

Task statuses support `assigned → accepted → in_progress → done`, with `blocked` requiring a reason. Older `in-progress` / `completed` values remain accepted for existing workflows. Every status or assignment change is recorded in task history and manager actions are audited. Related records are linked by their entity name and ID; the backend resolves the record's warehouse scope and validates every referenced warehouse against both assigner and assignee. Stock transfers must be in scope at both source and destination.

Operations Managers use the Control Tower to assign unassigned orders to a scoped warehouse and operator (single or bulk), assign booked shipments to scoped Delivery Coordinators, review delayed orders and escalated work, and decide failed deliveries. Failed-delivery decisions require a reason and are audited. These endpoints require `work.assign` or `shipment.track`; they do not grant permission to edit product, price, or financial records.

## Dashboard access

`GET /api/v1/staff/dashboard` returns data for the authenticated employee's normalized role and scope. The React staff dashboard selects a role-specific view. Navigation and record links are not authorization controls: every underlying API enforces the same permission and company/branch/warehouse checks.

| Role | Primary workspace |
| --- | --- |
| Super Admin | Setup and system administration |
| Business Owner | Company overview and approvals |
| Branch Manager | Branch team, stuck work, expenses, and sales |
| Operations Manager | Order, shipment, escalation, and dispatch operations |
| Warehouse Manager | Receiving, stock, transfers, and inspection |
| Warehouse Operator | Assigned pick/pack and receiving tasks |
| Delivery Coordinator | Shipment dispatch, attempts, and COD |
| Accountant | Payment verification, settlements, refunds, and expenses |
| Customer Support | Tickets, returns, and warranty claims |
| Procurement | Purchase requests, purchase orders, and suppliers |
| Product Manager | Product drafts, approvals, and catalog completeness |
| Marketing | Campaigns and coupon activity |
| Sales Representative | Assigned customers, targets, and follow-ups |

## Complete workflow data access

- `team.view`, `team.reassign`, and `team.remind` allow a manager to monitor and follow up on authorized reporting-team work. The employee's own task queue does not require team permissions.
- `work.assign`, `work.reassign`, and `work.escalate` are task-management permissions. Assignment is additionally restricted by reporting hierarchy and company/branch/warehouse scope.
- My Work exposes only work assigned to or historically relevant to the logged-in employee. Team Monitor exposes reporting-team employees and tasks, plus the manager's own reporting scope.
- The Operations Manager Control Tower uses `work.assign` for order and shipment assignment and `shipment.track` for failed-delivery decisions. Neither permission grants product, price, or financial mutation.
- A task may reference only a supported business record in the assigner and assignee's shared authorized scope. Cross-company, cross-branch, and cross-warehouse references receive 403 or 409 responses as appropriate.
- Task completion requires status/action authorization and does not close a task that still requires verification. The assigner/manager receives a completion notification and can review or close it.
- Empty or missing database records produce empty states or unavailable metrics. The system does not substitute demo values or fabricate dashboard counts.
