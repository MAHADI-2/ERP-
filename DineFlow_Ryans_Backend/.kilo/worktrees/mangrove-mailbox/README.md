# Ryan's Backend — DineFlow Pattern

This is Ryan's full backend reorganized to follow the DineFlow backend pattern.

## Structure

```text
backend/
├── src/
│   ├── api.js
│   ├── app.js
│   ├── config.js
│   ├── index.js
│   ├── model/
│   ├── midleware/
│   │   └── Authentication/
│   ├── userService&controller/
│   ├── BrandService&controller/
│   ├── CategoryService&controller/
│   ├── ProductService&controller/
│   ├── CartService&controller/
│   ├── WishlistService&controller/
│   ├── CompareService&controller/
│   ├── OrderService&controller/
│   ├── PaymentService&controller/
│   ├── ReviewService&controller/
│   ├── CouponService&controller/
│   ├── BannerService&controller/
│   ├── AlertService&controller/
│   ├── WarrantyService&controller/
│   ├── PCBuilderService&controller/
│   ├── DashboardService&controller/
│   ├── EMIService&controller/
│   └── utils/
```

## Run

```bash
npm install
```

Copy `.env.example` to `.env` and add your real values.

```bash
npm run dev
```

No demo-data seeder is included. Use approved test accounts and a dedicated
test environment for demonstrations; see [the demo guide](docs/DEMO_GUIDE.md).

See the [employee and customer user guide](docs/USER_GUIDE.md) and
[third-party license review notes](docs/THIRD_PARTY_LICENSES.md).

## Product image repair

Set `SERPER_API_KEY` and `IMAGE_ALLOWED_DOMAINS` in `.env` (only domains you are authorized to reuse), then run `npm run images:fill`. It defaults to `MONGO_URL_TEST`; `--dry-run` scans without search, downloads, uploads, or database writes. Use `--placeholders` to generate local SVG placeholders without contacting image-search or image hosts. Production requires `--target=production --confirm-production` and should only be used after approval. Search results use Cloudinary when all Cloudinary credentials are configured; otherwise they are stored under `UPLOAD_DIR` and served from `/uploads`.

## ERP data repair

The delivered-order cost backfill and warehouse/branch-link repair commands default to `MONGO_URL_TEST` and a dry run:

```bash
npm run backfill:delivered-order-costs -- --dry-run
npm run repair:warehouse-branches -- --dry-run
```

Review the output before applying changes. Both commands require `--target=production --confirm-production` for production; add `--apply` only after approval. The purchase-request correction audit is available to Super Admins and Business Owners at `POST /api/v1/purchase-requests/maintenance/flag-invalid`; it is dry-run by default and `{ "apply": true }` only marks invalid requests for correction without deleting them.

The original Ryan functionality/API logic has been retained; the main changes are project organization, ES Module syntax, DineFlow-style `api.js` routing, `config.js`, `index.js`, feature `Service&controller` folders, singular `model` folder, and DineFlow-style authentication naming.

## Customer authentication

The customer sign-in page supports mobile/email with password or OTP, and registration with OTP verification. Email OTP delivery requires `RESEND_API_KEY` and `MAIL_FROM`. Mobile OTP delivery uses Twilio; configure these backend environment variables without committing their values:

- `TWILIO_ACCOUNT_SID`
- `TWILIO_AUTH_TOKEN`
- Either `TWILIO_PHONE_NUMBER` or `TWILIO_MESSAGING_SERVICE_SID`

Registration verification signs the customer in automatically. Phone-only accounts use an internal non-deliverable email identifier for compatibility with existing user records; the API does not expose that identifier as the customer's email address.

`POST /api/v1/auth/logout` revokes the user's existing access tokens server-side. The user must sign in again to obtain a valid token.

## SSLCommerz sandbox checkout

Configure `SSLCZ_STORE_ID`, `SSLCZ_STORE_PASSWD`, `CLIENT_URL`, and `SERVER_URL` in the backend `.env`. The payment package (`sslcommerz-lts`) is already included. The gateway is explicitly initialized in sandbox mode; keep the store password private and use SSLCommerz sandbox credentials.

- `POST /api/payment/init` (authenticated) creates a pending order and returns `{ gatewayUrl }`; the versioned equivalent is `POST /api/v1/payment/init`.
- SSLCommerz posts to `/api/payment/success/:tranId`, `/api/payment/fail/:tranId`, and `/api/payment/cancel/:tranId`. Successful transactions are validated with SSLCommerz before payment status, order status, or cart contents are changed.
- Checkout item prices and totals are recalculated from the product catalog on the server; the submitted `total_amount` is not used as the charge amount.
- The frontend checkout is at `/checkout`; results are shown at `/payment/success`, `/payment/fail`, and `/payment/cancel`.

## Enterprise order, inventory, and regional integrity

Order checkout, payment collection, returns, expenses, and stock mutations use
the transaction helper. A MongoDB replica set or sharded deployment is
recommended for atomic multi-document writes. In standalone mode the current
helper runs the operation without a transaction, so production deployments
should not use standalone MongoDB for these workflows.

- Employee access is based on active `EmployeeAssignment` records. For legacy
  users with no assignment history, saved branch/region/warehouse fields may
  serve as a fallback; once assignment history exists, only active assignments
  grant regional access. Admin has global access.
- `POST /api/v1/inventory/stock-in`, `/stock-out`, `/stock-transfer`,
  `/stock-adjustment`, `/damaged`, and `/returned` require an `idempotencyKey`
  in the request body. A stable `referenceId` can be used when the caller
  already has a unique source-event reference. Reusing a key with different
  stock parameters returns `409`. Reservation and release use `referenceKey`.
- Orders snapshot product name, selling price, and purchase cost at checkout.
  Order state and payment state remain independent. COD starts pending; an
  authorized employee can record collection only after delivery and only for
  the exact order total.
- SSLCommerz attempts are independently tracked and become paid only after
  server-side gateway validation. A browser redirect is not proof of payment.
- Customers request returns with `POST /api/v1/returns` using
  `{ orderId, items: [{ product, qty }], reason, idempotencyKey }`. Employee
  status operations are warehouse-scoped. Return and refund workflows are
  implemented separately: return receipt/inspection does not itself complete a
  refund. Refunds have request, approval, processing, completion, and failure
  states; the completed refund is recorded in the financial ledger.
- `GET /api/v1/admin/financial` distinguishes delivered sales, payment
  collections, returns, refunds, and expenses. Date windows use
  `Asia/Dhaka`. Current product prices are not used to recalculate historical
  order costs.

Before deploying, preflight existing data and indexes for duplicate product/
warehouse inventory pairs, payment attempts, and new idempotency indexes.
Backfill active employee assignments and review legacy employee fields before
turning on regional APIs. Do not run destructive migrations against production
without a tested backup and an approved migration plan. No dashboard filler
records are generated.

## Update (Ryans menu / Q&A)

- `GET /api/v1/categories/menu` - category tree where every node also has its `brands` (for the mega menu: Top menu > group > item > All Brands / Acer / Apple ...).
- Category filters (`/products?category=`, `/products/filters`, `/brands/by-category/:slug`) now include ALL nested sub-categories, not just one level.
- `GET /api/v1/category-prices/:categoryName?limit=10&page=1` - current effective prices for active products in a category and its catalog descendants, ordered by most recently updated. `limit` defaults to 10 and accepts any positive safe integer.
- Product has new optional fields: `productCode` (e.g. 33.01.002.1139) and `specifications: [{label, value}]` for the Specifications tab. `specs` stays as the quick overview + sidebar filters.
- Product Q&A: `GET /questions/product/:productId`, `POST /questions` (login optional), admin: `GET /questions/admin/all`, `PATCH /questions/:id/answer`, `DELETE /questions/:id`.
- Menu data: `seed/data/ryans-menu.json`. Run `npm run import:menu -- --dry` first, then `npm run import:menu`. It never deletes or edits existing docs.
- `npm run seed` now refuses to run unless `--force` (it wipes data) and reads `MONGO_URL` correctly.
- `Category.alsoUnder`: a category that Ryans shows under several menus (Power Bank, Smart TV, Gimbal, ...) exists once and lists extra parents here; the tree/menu and product filters follow it.
- `seed/data/ryans-menu.json` now holds the full ryans.com header menu: 395 categories, 287 distinct brands, ~1000 brand-category links.

## CC Camera System Builder (Ryans /cc-builder)

- Slots: Camera, Video Recorder, Storage, Power Source, Connector (video-baluns / rj45 / bnc), Cable, Display, Keyboard (keyboard / mouse / combo), Router, Select Other Component (any product).
- Product has new fields `ccSlot` and `ccType`. Run `npm run tag:cc -- --dry` then `npm run tag:cc` to tag existing products from `seed/data/cc-builder-map.json` (after `npm run import:menu`).
- Routes: `GET /cc-builder/slots`, `GET /cc-builder/options/:slot?type=&q=`, `POST /cc-builder/check` `{ items:[{slot,product,qty}] }`, `GET /cc-builder/share/:code`, `POST /cc-builder` (login), `GET /cc-builder/my`, `POST /cc-builder/:id/add-to-cart`, `DELETE /cc-builder/:id`.

## Business logic overview (Bangla)

See [docs/BUSINESS_LOGIC_BN.md](docs/BUSINESS_LOGIC_BN.md) for a presentation-ready summary of customer checkout, orders/payments, inventory, procurement, role-based access, returns/refunds, and dashboards.
