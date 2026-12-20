# DineFlow Enterprise ERP Business Logic

## 1. Scope and implementation status

DineFlow is a single-company, multi-branch ERP with an e-commerce storefront.
Customers, employees, orders, stock, operational financial records, and journals
are stored in MongoDB. This document distinguishes implemented behavior from
enterprise controls that still require implementation; a model or menu item
alone does not mean a workflow is complete.

| Area | Current status |
|---|---|
| Order, payment, inventory, procurement, returns, refunds | Implemented workflows with validation and idempotency; multi-document atomicity requires a MongoDB replica set or sharded cluster. |
| Chart of Accounts, balanced journals, General Ledger, P&L, Balance Sheet | Implemented. Paid delivery, accepted GRNs, and generated payroll accrue balanced, idempotent journals. Period close is not yet complete. |
| Customer groups, group/customer price rules, wholesale credit limit and settlement | Implemented; order items snapshot the resolved price and credit exposure is atomically checked and updated. |
| Product-category VAT configuration | Implemented through effective-dated `TaxConfiguration`; administrators must configure and verify the applicable rates. |
| Bangladesh VAT/AIT snapshots | VAT and AIT use separate effective-dated configurations; orders store both tax amounts, rates, NBR VAT registration/Mushak references, and whether AIT is collected at checkout. NBR filing, return preparation, and statutory registers remain unimplemented. |
| Campaign spend and ROI reporting | Basic coupon-attributed ROI calculation is implemented; campaign spend is a manually maintained cumulative field, not a reconciled advertising-cost ledger. |
| Employee attendance and basic payroll | Attendance check-in/out, monthly salary-profile payroll generation, payslips, salary accrual journals, payroll payout records, and manager/admin/accountant salary-advance workflow are implemented. Statutory withholding remains unimplemented. |

## 2. Identity, roles, and distinct workflows

Customers use the `user` role. Staff roles are stored in canonical kebab-case
(`admin` is the stored `SUPER_ADMIN` role). Each staff role has a separate
workspace menu and dashboard context; shared dashboard components do not give
roles interchangeable responsibilities.

| Role | Dashboard focus and workflow |
|---|---|
| **SUPER_ADMIN (`admin`)** | Global company/configuration health, cross-company exceptions, security and audit. Creates companies, manages platform settings, and can resolve escalations. |
| **BUSINESS_OWNER (`business-owner`)** | Company-wide sales, cash, profitability and approvals above delegated limits. Reviews company performance and approves exceptional spend/purchases. |
| **BRANCH_MANAGER (`branch-manager`)** | Own-branch orders, staffing, stock alerts and branch expenses. Coordinates branch operations and approves within configured branch limits. |
| **OPERATIONS_MANAGER (`operations-manager`)** | Assigned-region throughput, delivery SLA, cross-branch bottlenecks, support escalation and fulfillment exception queues. Does not substitute for a branch manager’s local ownership. |
| **PRODUCT_MANAGER (`product-manager`)** | Catalog completeness, product approval/publishing, category and SKU quality, inventory availability, and product-level price-rule coordination. |
| **PROCUREMENT_MANAGER (`procurement-manager`)** | Purchase requests, supplier quotations, purchase orders, GRNs, supplier invoices, and replenishment decisions. Does not perform warehouse receiving controls. |
| **WAREHOUSE_MANAGER (`warehouse-manager`)** | Assigned warehouse valuation, replenishment, receiving/GRN review, transfers, adjustments, returns inspection, and operator workload. Owns warehouse control decisions. |
| **WAREHOUSE_OPERATOR (`warehouse-operator`)** | Assigned-warehouse pick lists, scans, packing, receiving tasks, dispatch handoff, and inventory lookup. Cannot approve adjustments or manage warehouse policy. |
| **SALES_REPRESENTATIVE (`sales-representative`)** | Assigned-region customer portfolio, visits/follow-ups, customer-group qualification, and sales orders using server-resolved retail/wholesale prices. |
| **MARKETING_MANAGER (`marketing-manager`)** | Campaign calendar, audience/region targeting, coupon performance, campaign spend, attributed sales and ROI. Does not approve its own restricted campaign spend. |
| **ACCOUNTANT (`accountant`)** | Cash/bank, collections, reconciliations, expenses, refunds, chart of accounts, journal approval/posting, and financial statements. Uses separation of duties for journals. |
| **CUSTOMER_SUPPORT_AGENT (`customer-support-agent`)** | Assigned customer tickets, order/return status, customer communications, and refund requests. Does not execute refund payments or alter stock directly. |
| **DELIVERY_COORDINATOR (`delivery-coordinator`)** | Dispatch queue, courier assignment/tracking, delivery exceptions, COD handoff, and settlement evidence. Cash is recognized only after reconciliation. |

Authorization is enforced by backend permissions and branch, warehouse, or
regional assignments; a dashboard menu is not an authorization boundary.
`src/EmployeeService&controller/workspaceService.js` contains role-specific
menus and `src/DashboardService&controller/dashboardService.js` builds scoped
dashboard data.

### Storefront assistant and human handoff

The storefront assistant gives catalog-based product guidance and looks up only
the signed-in customer's own orders. A customer can hand the chat context to
Customer Support; this creates a standard support ticket. Creating or messaging
a customer ticket requires authentication, and customer ticket reads are scoped
to its owner. Only customer-visible ticket notes are returned to the storefront;
internal notes are never included.
Product lookup follows the storefront's active-catalog visibility and searches
product names, SKU/barcode, brands, categories and descendants, tags,
descriptions, embedded specifications, and variant labels. Out-of-stock items
can still be found but are identified as unavailable. Prices use the same
effective listing price as the storefront, including active discounts and
flash sales; variant prices are not substituted for the page's base listing
price. A fresh product-page check remains authoritative before ordering.

Employees with `ticket.view` can work the support queue and send customer-visible
replies. The first employee to reply to an unassigned ticket claims it; replies
to tickets assigned to another employee require `ticket.manage`. Customer
messages move waiting tickets back into progress, and a message on a resolved or
closed ticket reopens it. The customer widget refreshes an open ticket every
5 seconds and the staff queue every 8 seconds; this is polling, not a WebSocket
or a guaranteed instant notification. When the assistant has identified one of
the customer's orders, the handoff links that order only after rechecking
ownership on the server.

Customer handoff routes:

- `POST /api/v1/customer-support/tickets`
- `GET /api/v1/customer-support/tickets`
- `GET /api/v1/customer-support/tickets/:id`
- `POST /api/v1/customer-support/tickets/:id/messages`

### Website support voice calls

Signed-in customers can start an audio-only WebRTC call from the storefront
assistant. Employees with `ticket.view` can mark themselves available in the
Customer Support Desk; the backend reserves one available employee for each
incoming call. If no employee is available or the employee does not answer
within 20 seconds, the customer is offered AI fallback separately. The
bilingual voice assistant starts only after the customer explicitly chooses
to continue and consents to Gemini processing; without that action the call is
not sent to AI.
Stale employee heartbeats release abandoned call reservations.

The AI uses Gemini Live for continuous Bangla/English voice, a female `Kore`
voice preset, and live transcript capture. Its opening identifies it as Namita,
DineFlow's AI support assistant, and kindly explains that human support is
currently helping other customers. The permanent `GEMINI_API_KEY` stays
on the backend; the browser receives only a single-use, short-lived token,
constrained to the configured Live model and audio session. Product and order
questions call the existing read-only customer assistant, which uses the
authenticated customer's own ERP data. The voice agent cannot place orders,
take payments, cancel orders, issue refunds, or change account details. Raw
audio streams directly from the browser to Gemini and is not stored by this
application; text transcripts are saved with the call for human-support
handoff. If the customer asks for a person or the agent cannot verify an answer,
it automatically creates a support ticket containing the latest question and
conversation context. The ticket appears in the Support Desk queue, and staff
replies are visible to the customer in the support chat. This is a message
handoff, not a second phone call. Human calls are not recorded. Calls and
transcripts have a two-hour MongoDB TTL (physical deletion can occur later
during MongoDB's cleanup cycle).
Configure `GEMINI_API_KEY` and, if needed, `GEMINI_LIVE_MODEL` on the backend.
Review Google's current pricing, model access, and data-processing terms before
using this with real customer/order data; free-tier availability and data
handling may not be suitable for production.

Call routes are authenticated and customer calls are owner-scoped. Staff call
routes require an active employee with `ticket.view`; employees can access only
calls assigned to their own account. Relevant routes include:

- `POST /api/v1/customer-support/calls` and `GET /api/v1/customer-support/calls/:id`
- `POST /api/v1/customer-support/calls/:id/offer`, `.../ice-candidate`,
  `.../gemini-session`, `.../transcript`, and `.../handoff`
- `GET`/`PUT /api/v1/staff/support-calls/presence`,
  `GET /api/v1/staff/support-calls/incoming`,
  `PATCH /api/v1/staff/support-calls/:id/accept`, and
  `POST /api/v1/staff/support-calls/:id/answer` or `.../ice-candidate`

This MVP is for calls made inside the HTTPS website, not calls to the existing
Grameenphone mobile number. It uses public STUN for initial WebRTC connectivity;
production deployments need a properly secured TURN service and network testing
for reliable connections across mobile/carrier and restrictive office networks.
The Gemini API key must be configured in the backend environment; TURN
credentials and telephony forwarding are separate deployment tasks. A standard
WhatsApp app or mobile number will not automatically route calls to this website.

## 3. Customer groups, wholesale pricing, and credit

### Customer classification and price resolution

Customer groups have a company, tier (`retail`, `wholesale`, or `vip`), optional
group discount, minimum order quantity, and active state. A customer is assigned
to a group by an authorized employee; the customer cannot select a more
favorable group during checkout.

Checkout resolves each line in this order:

1. Active customer-specific wholesale price.
2. Active group-specific price.
3. Group discount applied to the live product/variant price.
4. Product or variant selling price.

Rule eligibility checks company, product/variant ownership, currency, quantity
threshold, active state, and effective dates. The selected unit price, source,
and matching price-rule ID are copied to the order item. Later catalog or price
rule edits do not rewrite existing orders.

### Wholesale credit controls

Credit is available only to an authenticated customer with an active wholesale
group and an explicitly enabled credit profile. An employee configures the
credit limit; order placement checks available exposure using an atomic
conditional update, so concurrent checkouts cannot both spend the same limit.
Credit orders reserve stock like other orders. The remaining balance reduces
exposure when an authorized employee records a verified payment. Cancelling an
unpaid credit order releases its exposure; a partially paid credit order cannot
be cancelled as though no money had been received.

Customer credit profile endpoint: `PATCH /api/v1/customers/:customerId/credit-profile`.
Record a verified invoice payment: `POST /api/v1/credit-orders/:orderId/settle`.
Both actions require authorization; settlement requires an idempotency key and
an allowed payment method.

## 4. Double-entry accounting

### Chart of Accounts and journals

Each company has a unique account code per account. Account types are asset,
liability, equity, revenue, and expense. Parent/child accounts must belong to
the same company and use the same type and currency. Accounts referenced by
journals cannot have their code, type, parent, or currency changed; system
accounts cannot be deleted.

A journal line posts to one active detail account and has exactly one positive
debit or credit. Amounts are rounded to two decimal places. A journal must have
at least two lines, a positive total, and debit total equal to credit total to
the cent. The workflow is:

`draft → pending-approval → approved → posted`

An entry cannot be created directly as approved or posted, and its creator
cannot approve it. Only posted entries contribute to financial statements.
Posted source records should be corrected with a correcting journal rather
than edited in place.

### General Ledger and financial statements

- **General Ledger:** journal lines grouped by account and date, with an opening
  balance, debit, credit, and running balance.
- **Profit & Loss:** period revenue less period expenses, using posted
  revenue/expense accounts.
- **Balance Sheet:** asset, liability, and equity balances as of a date, plus
  current-period earnings. The response includes a balance check.

Routes (require `finance.view` except journal mutations):

- `GET /api/v1/chart-of-accounts`
- `GET /api/v1/general-ledger?account=<id>&currency=BDT`
- `GET /api/v1/reports/profit-and-loss?company=<id>&from=<date>&to=<date>`
- `GET /api/v1/reports/balance-sheet?company=<id>&asOf=<date>`
- `POST /api/v1/journal-entries`, then `PATCH /api/v1/journal-entries/:id/submit`,
  `/approve`, and `/post`.

Paid orders are automatically journal-posted when delivered; already-delivered
COD orders post when courier settlement is verified, and completed credit
orders post when fully paid. Accepted GRN quantities post inventory against
accounts payable. Monthly payroll generation accrues gross salary expense
against net payroll payable and payroll deductions payable. Entries are linked
to the source with a unique source-event key and are posted in the same
transaction as their operational event. The service initializes per-currency
system accounts (cash/bank, inventory, payable, revenue, VAT/AIT, COGS, payroll,
and employee advances receivable); verify account mapping and company policy
before production use.
Refund journals, supplier-payment journals, period close, and reversing-entry
controls are not yet automated.

### Security & Data Integrity

Order creation requires an authenticated user. Employee creation and invitations
are restricted to SUPER_ADMIN and BUSINESS_OWNER; employees may hold multiple
official roles, whose permissions are combined by the backend authorization
middleware. Legacy role values are not accepted by current role schemas.

Inventory value-changing operations post balanced journals in the same database
transaction as their `StockMovement`. Each journal uses that movement's ID and
operation as its idempotency source. Purchase cost is snapshotted on the
movement (and when a transfer is requested) so later catalog edits cannot
change the amount posted:

| Inventory movement | Debit | Credit |
|---|---|---|
| Stock-in | Inventory | Accounts Payable (or Cash when explicitly selected) |
| Stock-out | Cost of Goods Sold | Inventory |
| Damaged stock | Inventory Shrinkage | Inventory |
| Returned stock | Inventory | Cost of Goods Sold |
| Positive adjustment | Inventory | Inventory Shrinkage |
| Negative adjustment | Inventory Shrinkage | Inventory |
| Transfer dispatch | Inventory in Transit | Inventory |
| Transfer receipt | Inventory (sellable) and Inventory Shrinkage (damaged) | Inventory in Transit |
| Transfer shortage | Inventory Shrinkage | Inventory in Transit |

Transfer requests and approvals do not move inventory and therefore do not post
journals. A movement with no quantity/value change has no journal. Inventory
posting requires a positive purchase cost and a company assigned to the
warehouse; invalid accounting setup aborts the inventory transaction rather
than silently creating an unjournaled stock change. Accepted GRNs continue to
post against Accounts Payable using the GRN source record.

## 5. Bangladesh tax and compliance

`TaxConfiguration` supports effective dates, percentage/fixed rates,
inclusive/exclusive calculation, geography, tax nature (`VAT`, `AIT`, or
`CUSTOM`), explicit VAT/AIT rates, VAT registration number, Mushak code, AIT
withholding type, and an explicit AIT checkout collection flag. Checkout
resolves category VAT and AIT separately before company/location rules, stores
rates/codes/amounts on each order line, and stores the VAT/AIT totals in
`taxBreakdown`. AIT is not added to the customer payable unless its rule
explicitly sets `collectAitAtCheckout`.

Rates and classifications must be configured and verified against current NBR
requirements by the responsible accountant. The existing fallback rate is a
legacy default, **not an NBR compliance guarantee**; production should have
explicit, approved rules. Supplier withholding settlement, challan/return
preparation, VAT invoice numbering, statutory registers, and electronic filing
are not implemented.

## 6. HR, attendance, leave, and payroll

The employee subsystem manages identity, role, permissions, status,
regional/warehouse assignments, daily attendance, and basic monthly payroll.
Employees check in and out once per UTC work date; duplicate punches are
rejected. Authorized finance staff generate payroll for active employees with
a configured salary profile. Payslips snapshot basic salary, named allowances,
deductions, and net pay; generation is unique per employee and month and
automatically accrues a balanced journal. Admins, business owners, and
accountants can view company payroll and payout totals; employees can view only
their own payslips. Only admins can view the payroll generation date, while
authorized payroll viewers can see the payout date.

1. Maintain employee employment profile, salary basis, effective dates, and
   approved bank/payment details separately from login permissions.
2. Attendance API: `POST /api/v1/attendance/check-in`,
   `POST /api/v1/attendance/check-out`, and `GET /api/v1/attendance/mine`.
3. Employees submit leave requests with type, dates, and supporting evidence;
   their direct manager approves/rejects. Approved leave must reconcile with
   attendance and leave balances.
4. Configure `payrollProfile` through employee management, then generate a
   month with `POST /api/v1/payroll/generate` using `{ "period": "YYYY-MM" }`.
   The current basic workflow does not prorate attendance or calculate statutory
   tax/benefits.
5. Payslip routes: `GET /api/v1/payroll/mine` for an employee's own payslips
   and `GET /api/v1/payroll` for admins, business owners, and accountants.
   Payroll payout is recorded with its paid date; generated accruals are
   immutable source-linked journals.
6. Employees explain their need directly to their manager; employees do not
   create advance requests in the system. The manager submits the request to
   admin on behalf of a direct report, then admin approves/rejects and
   accounting records any disbursement. Disbursement debits
   employee advances receivable and credits cash. The next payroll that has not
   already been generated is the recovery start; each payroll deducts no more
   than the employee's remaining net pay, and unpaid balances carry forward
   until repaid. Recovery is finalized when payroll is marked paid. Only admins,
   business owners, and accountants can view advance reports or the advance
   deduction details. Employees do not get an advance report or advance-specific
   payslip detail; managers can submit requests but cannot view the report.
   Only admins approve requests, and only accountants record advance payments.
   `POST /api/v1/payroll-advances` submits a direct report's request,
   `GET /api/v1/payroll-advances/direct-reports` lists eligible employees,
   `GET /api/v1/payroll-advances/mine` and
   `GET /api/v1/payroll-advances` are restricted to admin, business-owner, and
   accountant roles; the first is self-scoped and the second returns the
   permitted company/report scope.
   `PATCH /api/v1/payroll-advances/:id/review` handles admin decisions and
   `PATCH /api/v1/payroll-advances/:id/pay` records accounting payment.

Do not treat role assignment or an employee record as an attendance or payroll
system.

## 7. Marketing and campaign ROI

Campaigns can target configured regions/warehouses and associate coupons.
Current campaign analytics attribute orders that use those coupon codes, have
`paid` or `collected` payment status, and fall within the campaign dates.
Cost-of-goods is calculated from order-time purchase-cost snapshots.

The current calculation is:

`contribution = attributed paid revenue − attributed COGS`

`ROI % = ((contribution − campaign spend) / campaign spend) × 100`

When spend is zero, ROI is `null` rather than an infinite or misleading value.
The response also includes order count, discounts, revenue, COGS, and spend.
Spend is currently a manually maintained campaign total, so audited
channel-level spend ingestion and attribution beyond coupon use remain future
work.

## 8. Order, payment, and inventory lifecycle

1. Checkout loads product, variant, customer group, price rules, configured
   category tax, coupon, shipping fee, and fulfillment warehouse on the server.
   Client-supplied totals are not trusted.
2. The order snapshots item prices, costs, wholesale-rule provenance, tax, and
   currency at creation. Order status and payment status are separate.
3. Stock is reserved at order placement for all current stock policies. A
   reservation increments reserved quantity; delivery consumes the reservation
   and reduces physical stock; cancellation or failed payment releases it.
4. Online payment is accepted only after server-side gateway validation.
   Duplicate callbacks and payment initialization are idempotent.
5. COD delivery is not cash collection. A verified courier settlement is
   required before recording the collection.
6. Paid cancellations and approved returns use the refund workflow. Return
   inspection records sellable, damaged, and rejected quantities before
   restocking.
7. Multi-record writes use transaction sessions. Production must use a MongoDB
   replica set or sharded cluster; a standalone MongoDB deployment cannot
   provide the same atomicity.

## 9. Related source locations

- Accounting: `src/model/ChartOfAccount.js`,
  `src/model/JournalEntry.js`, and
  `src/AccountingService&controller/accountingService.js`.
- Operational posting: `src/utils/operationalJournalPosting.js`,
  `src/GoodsReceivedNoteService&controller/goodsReceivedNoteService.js`,
  and `src/CodSettlementService&controller/codSettlementService.js`.
- Attendance/payroll: `src/model/Attendance.js`, `src/model/Payroll.js`,
  `src/model/PayrollAdvance.js`, and `src/EmployeeService&controller/hrService.js`.
- Customer groups and credit: `src/model/CustomerGroup.js`,
  `src/model/WholesalePricing.js`, and
  `src/WholesalePricingService&controller/wholesalePricingService.js`.
- Checkout and stock: `src/OrderService&controller/orderService.js`.
- Tax: `src/model/TaxConfiguration.js` and
  `src/PricingService&controller/pricingService.js`.
- Campaign analytics: `src/MarketingService&controller/campaignService.js`.
- Role-specific workspace/dashboard: `src/EmployeeService&controller/workspaceService.js`
  and `src/DashboardService&controller/dashboardService.js`.
