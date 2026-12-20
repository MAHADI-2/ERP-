# DineFlow — Business Logic

## ১. প্রকল্পের পরিচিতি

DineFlow একটি **একক প্রতিষ্ঠানের (single-company) e-commerce storefront ও
multi-branch ERP**। Customer অনলাইনে পণ্য খুঁজে order করতে পারে; প্রতিষ্ঠানের
কর্মীরা role ও দায়িত্ব অনুযায়ী order, inventory, procurement, delivery, finance
এবং support পরিচালনা করে। এটি multi-vendor marketplace হিসেবে তৈরি নয়।

এই নথি বর্তমান source code-এ থাকা workflow-এর সারাংশ; এটি কোনো live database,
চালু payment provider, বা production deployment-এর নিশ্চয়তা নয়।

## ২. ব্যবহারকারী ও প্রবেশাধিকার

- **Customer (`user`)**: storefront ব্যবহার, নিজের order দেখা/বাতিলের যোগ্য
  order বাতিল করা এবং delivered order-এর জন্য return চাওয়া।
- **Super Admin (`admin`)**: সব company/branch/warehouse-এর platform-level
  administration।
- **Business Owner**: company-level oversight এবং নির্ধারিত approval।
- **Branch/Operations Manager**: branch বা অনুমোদিত region-এর operation।
- **Product/Marketing Manager**: catalog, promotion ও campaign-সংক্রান্ত কাজ।
- **Procurement Manager**: purchase request/order ও supplier workflow।
- **Warehouse Manager/Operator**: warehouse stock, receiving, transfer ও
  fulfillment কাজ।
- **Sales Representative**: অনুমোদিত customer/order workflow।
- **Accountant**: finance, payment verification/settlement এবং refund workflow।
- **Customer Support Agent**: support ও return/refund-সংক্রান্ত অনুমোদিত কাজ।
- **Delivery Coordinator**: shipment ও delivery workflow।

Role থাকলেই সব data দেখা যায় না: backend permission যাচাই করে এবং staff-এর
warehouse/region assignment অনুযায়ী data সীমিত করে। Workspace API একই
permission থেকে sidebar menu তৈরি করে। Suspended, blocked, বা login-অযোগ্য
employee protected staff operation করতে পারে না।

## ৩. Customer order ও checkout

1. Customer cart থেকে অথবা নির্বাচিত product দিয়ে order শুরু করে।
2. Server catalog থেকে product, price, purchase-cost snapshot ও quantity
   যাচাই করে; browser পাঠানো total-কে চূড়ান্ত charge হিসেবে ধরে না।
3. Address ও configured pricing rules থেকে tax, shipping fee, coupon discount
   এবং payable total হিসাব হয়। EMI বেছে নিলে EMI-যোগ্য product ও bank/tenure
   যাচাই করা হয়।
4. Address অনুযায়ী fulfillment warehouse নির্বাচন হয়। Stock না থাকলে order
   গ্রহণ করা হয় না।
5. Order-এর শুরুতে `orderStatus = pending` এবং `paymentStatus = pending` হয়।
   Order item-এ checkout-সময়ের price/cost ও tax-related snapshot সংরক্ষিত হয়,
   যাতে পরে product-এর বর্তমান দাম বদলালেও পুরোনো order-এর হিসাব না বদলায়।
6. Company-র stock policy `on_order` হলে order তৈরির সময় stock reserve হয়;
   `on_payment` হলে payment নিশ্চিত হওয়ার পর reserve হয়।
7. একই customer-এর `idempotencyKey` দিয়ে retry এলে, আগে তৈরি order থাকলে সেটি
   ফেরত দেওয়া হয়—একই checkout বারবার চালিয়ে duplicate order/stock reservation
   তৈরি করার ঝুঁকি কমে।

## ৪. Order ও payment lifecycle

### Order fulfillment

সাধারণ flow:

`pending → confirmed/processing → picking → packed → ready-for-dispatch → shipped → out-for-delivery → delivered`

বাস্তব transition আগের status-এর ওপর নির্ভরশীল; যেকোনো status-এ ইচ্ছেমতো jump
করা যায় না। Delivery ব্যর্থ হলে `failed-delivery` থেকে delivery retry, সফল
delivery, অথবা অনুমোদিত cancellation করা যায়। প্রতিটি status পরিবর্তন history-তে
রাখা হয়।

Customer সাধারণত `pending` বা `confirmed` order বাতিল করতে পারে। Staff-এর
অনুমোদিত cancellation-এ reserved stock release হয়। ইতিমধ্যে টাকা নেওয়া হয়ে
থাকলে cancellation নিজে টাকা ফেরত দেয় না—একটি refund request তৈরি করে।

### Payment

- **COD**: delivery complete হওয়া মানেই টাকা পাওয়া হয়েছে—এমন নয়। Courier/COD
  collection ও settlement যাচাই হওয়ার পরই collection হিসেবে হিসাব হয়।
- **Online/SSLCommerz**: browser redirect একা payment-এর প্রমাণ নয়। Server-side
  gateway validation সফল হলে payment status আপডেট হয়।
- **EMI**: EMI-যোগ্যতা ও নির্বাচিত bank/tenure যাচাই করে payable amount সংরক্ষণ
  হয়।
- Order status ও payment status আলাদা field; তাই “delivered” এবং “paid/collected”
  একে অপরের বিকল্প নয়।

## ৫. Inventory ও warehouse

- Inventory product/variant ও warehouse-ভিত্তিকভাবে সংরক্ষিত।
- Available quantity হিসাব করার সময় physical stock থেকে reserved এবং in-transit
  stock বাদ দেওয়া হয়।
- Stock in/out, adjustment, reservation, damage, return ও transfer-এর জন্য
  movement history রাখা হয়।
- Stock mutation-এ positive whole-number quantity এবং `idempotencyKey` অথবা
  stable `referenceId` লাগে। একই key ভিন্ন operation-এ ব্যবহার করলে conflict
  হয়; retry-তে একই movement দ্বিগুণ প্রয়োগ হওয়া ঠেকানো হয়।
- Stock transfer flow:
  `requested → approved → dispatched → received → completed`। Dispatch-এ
  source warehouse থেকে quantity কমে in-transit হয়; receive-এ shortage/damage
  আলাদা করে reconcile করা হয়।
- Low-stock alert company configuration-এর threshold ব্যবহার করে।

## ৬. Procurement ও goods receiving

1. অনুমোদিত employee target warehouse, পণ্য ও expected purchase price দিয়ে
   Purchase Request (PR) তৈরি করে (`draft`)।
2. Requester PR submit করলে status `submitted` হয়।
3. Expected total company-র `approval.purchase.L1_MAX` configuration-এর মধ্যে
   হলে assigned Branch Manager অনুমোদন দিতে পারে; limit ছাড়ালে Business Owner
   অথবা নির্ধারিত purchase approver delegate প্রয়োজন। Super Admin override করতে
   পারে।
4. অনুমোদিত procurement workflow থেকে Purchase Order supplier-কে পাঠানো হয়।
   PO আংশিক বা সম্পূর্ণ receive করা যায়; received quantity ordered quantity
   অতিক্রম করতে পারে না।
5. Goods Received Note (GRN)-এ received, accepted, damaged/rejected quantity
   ও quality inspection-এর তথ্য রাখা হয়। গ্রহণযোগ্য পণ্য warehouse inventory-তে
   যোগ হয়; PO `partially-received` বা `fully-received` হয়।

## ৭. Return ও refund

### Return

- Customer কেবল নিজের **delivered** order-এর জন্য return চাইতে পারে।
- Return deadline delivery-র সময়কার configured return window থেকে নির্ধারিত
  হয় (default ৭ দিন)।
- একই order-এ কোনো product-এর মোট return quantity কেনা quantity ছাড়াতে পারে না।
- Return request-এ idempotency key লাগে; একই key ভিন্ন order/item/reason-এর জন্য
  পুনর্ব্যবহার করলে request প্রত্যাখ্যাত হয়।
- Return status:
  `requested → under-review → approved → pickup-scheduled → received → quality-inspection → resolved → closed`;
  উপযুক্ত ধাপে request reject-ও হতে পারে।
- Quality inspection-এ প্রতিটি ফেরত item-এর পরিমাণ
  `sellable + damaged + rejected` হিসেবে মিলতে হয়।

### Refund

- Refund amount বাস্তবে পাওয়া payment-এর বেশি হতে পারে না; return-ভিত্তিক refund
  returned items-এর value এবং আগে সম্পন্ন refund-ও বিবেচনা করে।
- Refund approval amount ও `approval.refund.L1_MAX` / `L2_MAX` configuration
  অনুযায়ী role-ভিত্তিক হয়।
- Approval বা processing-এ টাকা ফেরত হয়েছে বলে গণ্য হয় না। Refund `completed`
  হলে একবারই financial transaction ledger entry তৈরি হয়।

## ৮. Dashboard, reports ও finance

- Staff dashboard-এ role অনুযায়ী KPI, approval, alert, work queue, quick action
  এবং report link দেখানো হয়; Admin dashboard-এ company-level overview থাকে।
- Dashboard data live orders, payments, inventory, procurement, returns ও
  configured business records থেকে হিসাব হয়; বানানো sample KPI দেখানোর উদ্দেশ্য
  নেই।
- Revenue reporting-এ delivered order ও payment state আলাদা করে দেখা হয়। COD
  collection যাচাই না হওয়া পর্যন্ত collected revenue হিসেবে গণনা হয় না।
- Historical order cost order-এর snapshot থেকে নেওয়া হয়; বর্তমান product cost
  দিয়ে পুরোনো order পুনর্গণনা করা হয় না।
- Business date/time reporting `Asia/Dhaka` timezone অনুসারে করা হয়।

## ৯. Data integrity ও operational requirements

- Order, payment, stock movement, return/refund—এ ধরনের একাধিক record একসঙ্গে
  বদলানো workflow-এ transaction helper ব্যবহৃত হয়। Production-এ consistent
  multi-record atomicity-এর জন্য MongoDB replica set বা sharded deployment
  ব্যবহার করা উচিত; standalone MongoDB-তে helper transaction ছাড়া চালাতে পারে।
- Order status history, stock movement, refund/collection record ও audit log
  সংশ্লিষ্ট operation-গুলোর traceability দেয়।
- Dashboard এবং staff workflow কাজ করতে backend API, MongoDB, company settings,
  active employee account, permissions এবং প্রয়োজনীয় branch/warehouse
  assignments সঠিকভাবে configure থাকতে হবে।

## ১০. Presentation-এর জন্য সংক্ষিপ্ত পরিচিতি

> DineFlow একটি single-company e-commerce ও ERP system। Customer storefront
> থেকে পণ্য কিনে order করতে পারে; server price, tax, coupon, shipping ও
> warehouse stock যাচাই করে। এরপর payment এবং fulfillment আলাদা lifecycle-এ
> চলে। Staff-এর কাজ role, permission এবং warehouse/region assignment অনুযায়ী
> সীমাবদ্ধ। Inventory movement, purchase approval, receiving, return ও refund
> workflow-তে validation, history এবং idempotency ব্যবহার করা হয়—যাতে ভুল
> stock change, duplicate operation এবং অনুমোদনবিহীন access কমানো যায়।

## ১১. প্রধান source locations

- `src/OrderService&controller/orderService.js` — checkout, order state,
  cancellation ও stock reservation।
- `src/PaymentService&controller/paymentService.js` — online payment callback
  ও payment status।
- `src/InventoryService&controller/inventoryService.js` — stock movement ও
  warehouse transfer।
- `src/PurchaseRequestService&controller/purchaseRequestService.js` এবং
  `src/PurchaseOrderService&controller/purchaseOrderService.js` — procurement।
- `src/ReturnService&controller/returnService.js` এবং
  `src/RefundService&controller/refundService.js` — return/refund।
- `src/EmployeeService&controller/workspaceService.js` ও
  `src/midleware/Authorization/permissionMiddleware.js` — staff menu ও
  authorization।
- `src/DashboardService&controller/dashboardService.js` — dashboard/report
  metrics।
