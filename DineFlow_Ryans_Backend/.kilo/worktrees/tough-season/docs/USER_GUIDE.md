# User Guide

## Customer storefront

- Browse products from `/` and use `/login` for customer sign-in.
- Customer accounts do not receive staff workspace or admin-dashboard links.

## Employee workspace

- Sign in at `/staff/login`; employees are taken to `/staff/dashboard`.
- Use the role- and permission-filtered navigation provided by the workspace. Branch, region, and warehouse access remains enforced by the backend.
- **My Work** shows your assigned task queue and audit-log activity. The timeline links to records when a supported record link exists; missing audit/task data is shown as an empty state, never as sample activity.
- Admin and Super Admin accounts use the executive dashboard at `/staff/dashboard`; other roles see their role-specific dashboard.
- The business assistant is available to staff whose workspace includes `reports.view`.
- Staff with `finance.view` can compare monthly or date-filtered sales, collections, pending COD, refunds, COGS, profit, and stock valuation across Finance, Reports, Dashboard, Orders, and Inventory. Use the same date and warehouse filters on each screen.
- Staff without `finance.view` can use their operational dashboards and inventory quantities; financial summary fields and stock valuation amounts are withheld by the API.
- If an order item has no valid purchase-cost snapshot, Finance displays a cost-missing warning and does not report gross or net profit as zero.
- Dashboards use role-specific views and deep-link metrics to their record lists; the backend remains the source of truth for scope and permissions.

## Employee reporting and work assignment

- Employee profiles include **Reports To** and **Team**. These values are editable in Employees > Invite/Edit by authorized administrators and branch managers (for their direct reports).
- Standard reporting defaults follow the Branch Manager → Operations/Warehouse/Procurement/Finance/Support/Marketing/Sales structure; Operators report through their Warehouse Manager or Operations Manager.
- No hierarchy backfill has been run for the seven ambiguous existing employees. Employees with no manager are identified by an **Manager unassigned** warning; an authorized Owner or Super Admin can open Edit Employee and select each manager manually. Do not apply a backfill for those records.
- Managers assign and reassign tasks within their reporting team and branch/warehouse scope. The review workflow is `assigned` → `accepted` → `in_progress` → `submitted` with a saved result → `approved` or `returned-for-rework` with a comment → `closed`; blocking work requires a reason. The task assigner reviews each submission. Stock counts accept a total or per-product quantities, pick/pack work requires a completion confirmation, goods receiving records accepted/damaged quantities, and daily reports store text. Optional attachments can be added when submitting.
- Create child tasks from a task you own to delegate the work down the reporting chain. Each child inherits the parent’s company, branch, and warehouse. A parent cannot be submitted until all children are approved or closed. Stock-count results show the counted/system quantities and difference during review.
- Use the `needsCorrection` flag and correction reason on existing purchase requests flagged by the purchase validation audit. Purchase limits are configurable with `purchase.validation.MAX_QUANTITY`, `purchase.validation.MAX_UNIT_COST`, and `purchase.validation.MAX_TOTAL`.

## Branch Manager — My Team

- Open **My Team** at `/staff/team` to see employees assigned to your branch and its warehouses. The backend derives the scope from your branch and active employee assignments; a branch filter outside that scope is rejected.
- Filter the roster by role, account status, and activity date range. The table shows today's attendance, last recorded audit activity, active/overdue employee tasks, and period work counts: assigned, submitted, approved, returned, overdue, orders picked/packed, GRNs, and shipments. Counts link to their underlying records where available and use the selected branch/warehouse scope.
- When **Submitted** is greater than zero, select that number or the employee name to open the employee detail. The **Submitted & reviewed work** section shows the submitted result text/counts/notes, stock variance, attachments, review comment, and current task status.
- **Last activity** includes audit records and task lifecycle history such as assigned, accepted, started, submitted, approved, returned, blocked, and closed. The employee detail **Activity timeline** shows task events with timestamps and links to the task.
- Attendance records late check-ins and early check-outs with their required reasons. Employees submit leave requests with a type, date range, and reason; only their direct manager can approve or reject. Rejections include the manager's comment. Approved leave appears in attendance. After configured checkout time, the scheduled job marks employees without a check-in or approved leave as absent; reruns are idempotent.
- Admin or Owner sets an employee's monthly basic salary from Employee edit. Payroll calculates present, late, absent, and approved-leave days. After 9:00 AM check-in is late; every third late day deducts one day's salary. Approved leave is not absence.
- Admin, Branch Manager, Owner, and Accountant can open the monthly Attendance sheet. It shows present, late, absent, on-leave, early-left, and late-minute totals for each employee, plus the selected employee's day-by-day attendance history. Super Admin selects a company when punching or reviewing a company attendance sheet.
- Super Admin and other active employee accounts can use Check in/Check out on the Attendance page. Company-less Super Admin accounts select a company for the punch.
- Open Payroll to generate the selected month. The table shows present/late/absent/leave counts, late deduction days, payable days, net pay, and status. An employee's **Paid** button or the **Paid all** action marks generated payslips paid. The report shows total payable, total paid, and remaining amount.
- Payroll salary sheet shows monthly basic salary, calendar daily rate, daily present earning, daily late earning, approved-leave earning, absent deduction, late-deduction amount, and final net pay.
- Approved leave is deducted at the employee's daily salary for salary calculation. Absent uses a full daily deduction and every three late days deduct one daily salary. **Paid** or **Paid all** pays only the final net payable after these deductions.
- Super Admin selects the company on Payroll before generating or paying a period. The Employees table shows each employee's configured monthly salary or **Not set**.
- The left staff sidebar scrolls independently with a visible scrollbar so every menu item remains reachable without scrolling the whole page.
- Payroll is available only to Super Admin, Owner, and Accountant. The Salary Payment Report shows each employee's daily salary, deductions, net payable, paid amount, and payment status.
- Tasks assigned to an employee marked absent or on approved leave show an availability warning and reassign suggestion. Employees can view only their own attendance and leave; managers see their reporting team.
- Select an employee to open their activity timeline and assigned/completed task queue. Timeline records and task records link to their corresponding staff pages when a link is available.
- **Stuck work** combines open employee tasks with branch-scoped orders, submitted purchase requests, support tickets, returns awaiting inspection, pending GRNs, and booked shipments. It uses their real status/history timestamps and configurable thresholds. **Overdue** lists open employee tasks with an elapsed due date. Each stuck item reports its status, age, who it is waiting on, and recorded blocker/next-action note; if no note exists, it says that no blocker note was recorded.
- Reassign work only to an active member of the same visible team, send an in-app reminder, add a note, or escalate to active Operations Manager/Owner accounts. Reassignment and manager actions are written to the audit log.
- Approvals lists submitted purchase requests for the selected branch/warehouse scope. Approval calls the existing purchase-request authorization and threshold checks, so a request outside your authority is rejected; use the linked record to review its details.
- **Stuck Work**, **Overdue Tasks**, and **Team Today** dashboard cards link to the corresponding team lists. **Team Today** counts today's recorded audit events; it is not an attendance total.
- Owners and Admins can open **Work & Team Overview** at `/staff/work-overview`. Choose a branch, employee, and date range to view task results, attendance, on-time rate, operational counts, and each task's assignment/review chain. The page is read-only and links metrics to records.
- Work & Team Overview supports Monthly and Yearly periods and includes separate Leave decision history and Salary/paid history for each employee. Leave history shows requested dates, type, reason, manager decision, reviewer, and timestamp; salary history shows monthly salary, deductions, net payable, paid amount, and status.
- Leave decisions remain in a month/year decision history with employee, leave type, dates, reason, approved/rejected status, reviewer, review comment, and reviewed timestamp.
- Super Admin, Owner, and Operations Manager can select a branch. Branch Managers see only their own assigned branch/warehouses. Other roles see only their own **My Work** page; backend requests for the team endpoints return 403 without the relevant permission.
- Only Super Admin and Owner can edit the seven Team & Work Monitor SLA thresholds in **System Settings**. Thresholds are stored per company under `team.sla.*` and are measured in hours.

## Operations Manager — Control Tower

- The Operations Manager control tower shows company-scoped unassigned orders, orders open for more than 24 hours, failed deliveries, shipments awaiting dispatch assignment, escalations, team workload, and shipments scheduled in today's dispatch list.
- Assign one or multiple unassigned orders by selecting a warehouse and a Warehouse Operator. The backend verifies the manager's warehouse scope, the employee's reporting team and warehouse assignment, and the linked order before creating audited work.
- Assign shipments awaiting dispatch to a Delivery Coordinator. For a failed shipment, enter a reason and choose **Re-attempt**, **Return to origin**, or **Cancel**; each decision is audited.
- The task service also checks the warehouse scope of linked orders, shipments, tickets, returns, GRNs, purchase requests, purchase orders, and both ends of a stock transfer for the assigner and assignee.

## Barcode labels and inventory scanning

- Staff with `inventory.view` can open **Barcode Labels** from the workspace. Scan or type a product/variant barcode or SKU and press Enter; repeated scans increase the requested print quantity.
- The label screen renders Code 128 and QR codes locally, with A4-sheet and 40×25 mm print layouts. Existing product/variant barcode fields are reused; staff with `product.publish` can generate and save a missing code.
- An unknown code offers a link to create a product with the scanned code prefilled. Product creation still requires the existing `product.create` permission.
- On Inventory, scan a code to filter records to the matched product. Warehouse scoping continues to be enforced by the inventory API.
- On Warranty Claims, scan a serial number into the search field and press Enter; the existing warranty lookup matches warranty codes and serial numbers.
- Warehouse staff can scan into New GRN receiving: choose an approved or partially received purchase order, scan its product/variant barcode or SKU once per unit, and submit the idempotent receipt.
- Warehouse operators can open Pick List or Pack and scan each instruction item. Picking records one unit per scan; packing starts only after every ordered unit is picked and records one unit per scan.
- POS and serial-unit workflows are separate later tasks; the barcode foundations do not replace POS or serial-unit inventory management.

## Bookmarks from the former admin portal

Existing `/admin` bookmarks remain supported as redirects into `/staff`. For example, `/admin/orders` redirects to `/staff/orders`, and `/admin/finance` redirects to `/staff/finance`. Dashboard detail and regional URLs retain their route suffix. The old admin layout is no longer served.

## Complete workflow verification

- Dashboard KPIs, detail queues, inventory, expenses, and work lists use the backend's live scoped data. Empty results are displayed as empty states rather than sample numbers.
- Reporting relationships are configured by authorized administrators through employee edit fields; employees with no manager or ambiguous legacy mappings must be corrected manually.
- Work can be assigned to a subordinate and submitted with a stored type-specific result; the assigner can approve or return it for rework. Parent tasks remain blocked until child work is approved.
- Leave decisions are restricted to the employee's direct manager; approved leave is reflected in attendance, and the scheduled absence job skips employees on leave or already checked in.
- Regional division dashboards load through the regional dashboard API and continue to enforce the caller's region access.
- Operations Managers can assign unassigned orders and booked shipments, handle failed-delivery decisions, and monitor team workload and dispatch plans using real records.
- Employees see only their own and authorized reporting work. Managers see only reporting-team and permitted branch/warehouse activity.
- The production frontend build passed. Remaining frontend lint findings are warnings in existing code and are reported honestly in `PROGRESS.md`.
