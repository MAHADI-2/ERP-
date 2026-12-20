# ORDER_RULES.md

**Version:** v1.0 (Phase 6)
**Status:** Single Source of Truth — Storefront, Cart, Checkout and Customer Order Rules
**Business Model:** Single-Company Multi-Branch ERP + E-commerce (NOT marketplace)
**Last Updated:** 2026-11-17

---

## 1. Overview

Phase 6 covers the customer-facing purchase lifecycle: storefront product listing/variant selection, cart persistence, server-validated checkout (coupon, country tax/shipping, multi-currency), and customer orders (stock reservation, snapshot immutability, cancel releases stock, guest checkout). All monetary thresholds, tax rates, shipping fees and currency rates are config-driven via `SystemSetting` — **no hardcoded amounts in request-handling logic**.

---

## 2. Storefront (Product Listing & Variant Selector)

### Product model (`src/model/Product.js`)
- `name`, `slug`, `sku`, `barcode`, `brand` (ObjectId → Brand), `category` (ObjectId → Category), `company`.
- `price` (base selling price), `compareAt`, `wholesale`, `discountPrice`, `minSellingPrice`, `purchaseCost`.
- `tax`: `{ type: "percent"|"fixed", value, inclusive }`.
- `stock`, `minStockThreshold`, `reorderLevel`.
- `variants[]`: embedded product variants, each with `name`, `sku`, `price`, `purchaseCost`, `stock`, `weight`, `dimensions`, `isActive`.
- `status`: draft / pending-approval / published / rejected / archived / suspended. Storefront lists only `isActive: true` (and typically `status: "published"`) products.

### Variant selection
- A variant is identified by `productVariant` (ObjectId → ProductVariant document) or by embedded variant `sku`.
- The cart/order line carries `product`, `productVariant`, `qty`, `name` (`"Product - Variant"`), `model` (product-level `productCode || sku`), `price`, `stock`, `outOfStock`.
- Variant stock is resolved per `product + productVariant` from `Inventory` (source of truth), falling back to `ProductVariant.stock` / `Product.stock` when no warehouse stock row exists.

### Pricing (`src/PricingService&controller/pricingService.js`)
- `resolveSellingPrice({ product, variant, customerGroup, country })`: resolution order — customer-group promo → customer-group override → variant price → product base price → wholesale (when customerGroup=wholesale). Returns `sellingPrice`, `compareAtPrice`, `cost`, `marginPercent`, `source`.
- No hardcoded currency rates or tax amounts.

---

## 3. Cart & Checkout

### Cart (`src/model/Cart.js`, `src/CartService&controller/cartService.js`)
- Cart is keyed by `user` (authenticated) or `cartId` (guest).
- `addItem({ userId, cartId }, { product, productVariant, qty })` merges duplicate lines (same product + variant) and validates requested qty against available stock.
- `getCart(userIdOrCartId, { district, city, division })` returns lines plus `itemCount`, `subtotal`, `shippingFee`, `freeShippingThreshold`, `total`.
- Shipping fee for the cart destination is computed by the shared `pricingService.getShippingFee` (settings-driven, district/division zone resolution, free-shipping threshold).

### Coupon validation — server-side only (`src/CouponService&controller/couponService.js`)
- `evaluate(code, subtotal, userId)` returns `{ coupon, discount }` or throws `AppError`.
- Validates: code exists + `isActive`, not expired (`expiresAt`), usage limit not reached (`usedCount < usageLimit`), once-per-user (`usedBy` excludes `userId`), `subtotal >= minOrder`.
- Discount: `percent` → `round(subtotal * value / 100)` capped at `maxDiscount`; `fixed` → `value`; always `min(discount, subtotal)`.
- `markUsed(couponId, userId)` increments `usedCount` and adds `userId` to `usedBy`.
- Coupons are NEVER trusted from the client; the subtotal is recomputed server-side from cart items.

### Tax & shipping by country/region (`src/PricingService&controller/pricingService.js`)
- `getApplicableTax({ company, country, division, district }, appliesTo, targetId)`: resolution order district → division → country → catch-all, most specific active `TaxConfiguration` wins. No tax → 0.
- `computeTax(baseAmount, tax)`: percent exclusive (`base * rate/100`) or inclusive (`base * rate/(100+rate)`); fixed value.
- `getShippingFee({ district, city, division }, subtotal)`: free if `subtotal >= freeAbove`; else ShippingZone (district/division) else settings `shipping.insideDhaka` / `shipping.outsideDhaka`.

---

## 4. Orders

### Order model (`src/model/Order.js`)
- `orderNumber` (unique), `user` (ObjectId → User; **null for guest checkout**), `company`, `branch`, `warehouse`.
- `shippingAddress` snapshot: `{ name, email, phone, address, division, district, city, area, addressType }` — preserved exactly as submitted, including for guests.
- `items[]` snapshot (immutable after creation): `{ product, productVariant, name, model, qty, price, purchaseCost, tax (rate/amount/inclusive), currency, exchangeRate, originalPrice, displayPrice, lineTotal }`.
- `currency` (order-level, uppercase), `exchangeRate` (order-level).
- `subtotal`, `discount`, `shippingFee`, `total`, `paymentMethod`, `paymentStatus` (pending/paid/failed/refund-pending/refunded), `orderStatus` (pending/confirmed/processing/.../delivered/cancelled/...).
- `stockReserved` (boolean), `stockFinalized` (boolean), `tranId`.
- Order status events are stored only in `OrderStatusHistory`.

### Order creation (`src/OrderService&controller/orderService.js`)
- `createOrder(userId, body, req, options)`: builds items via `buildItems` (looks up Product + ProductVariant, applies tax, captures snapshot prices), resolves warehouse from shipping address district/division, computes shipping fee, applies coupon, persists `PaymentTransaction`, records status history.
- **Buy-now** (`body.items` provided) bypasses the cart; **cart checkout** reads `cartService.getCart(userId)`.
- Guest checkout (`userId === null`): no `user` set, `shippingAddress` customer data preserved, order still created with an `orderNumber`.
- Stock is reserved when the order is created, independent of the legacy `stock.policy` setting.

### Stock reservation policies (`src/model/SystemSetting.js` key `stock.policy`)
- `reserveStock(session, items, warehouseId, order)` runs inside `createOrder`. It increments `Inventory.reservedStock` and creates `InventoryReservation(status="reserved")` plus a `StockMovement`; it does not reduce `Inventory.physicalStock`. Sets `order.stockReserved = true`. Fails with an `AppError` when available stock is insufficient.
- `stock.policy=on_payment` no longer defers reservation; payment confirmation reuses the already-created reservation idempotently.
- On delivery, `finalizeStock` atomically reduces physical and reserved quantity and marks the reservation `consumed`. Cancellation marks a still-reserved reservation `released`.
- `availableStock = physicalStock - reservedStock - inTransitStock` (Inventory virtual). Negative stock allowed only when `stock.allowNegative` is true.

### Cancel releases stock (`cancelOrder`)
- Only non-fulfilled orders can be cancelled (`pending`, `confirmed` for customers; more statuses for admin/employee).
- `releaseReservation(session, order, reason)`: single atomic claim releases only reservations still `status="reserved"` → `released`, increments `Inventory` back, creates `StockMovement`, sets `order.stockReserved = false`, `orderStatus = "cancelled"`. Idempotent: a released reservation is never released twice.
- Paid orders create exactly one `Refund` request (status `requested`); money is not moved here.

### Snapshot immutability
- Item `price`, `purchaseCost`, `tax`, `currency`, `exchangeRate`, `originalPrice`, `displayPrice` are frozen at order creation. Changing the live Product price/cost afterward does NOT alter a persisted Order's items or `total`.

### Multi-currency
- Order stores order-level `currency` + `exchangeRate`; each item stores `originalPrice` (seller currency), `currency`, `exchangeRate`, `displayPrice` (converted). `convertCurrency({ amount, fromCurrency, toCurrency, exchangeRate })` looks up `SystemSetting: currency.<FROM>_<TO>` when no rate provided, falling back to parity (1) for same/missing.

### Guest checkout
- `createOrder(null, { shippingAddress, items, ... })` creates an order with `user = null`. `shippingAddress` (name, email, phone, address, division, district, city) is preserved verbatim. `orderNumber` is generated. No customer account is required.

### Payment confirmation
- `paymentService.handleSuccess(tranId, body)` (SSLCommerz webhook/success): validates the gateway response, marks `PaymentTransaction` paid, sets `order.paymentStatus = "paid"` and `orderStatus = "processing"`, and clears the cart. Failed/cancelled payments release reserved stock via `releaseOrderReservation`. Idempotent (duplicate `val_id` → `duplicate`, no double reserve).

---

## 5. Related models

- `Inventory` (`physicalStock`, `reservedStock`, `inTransitStock`, `damagedStock`, `batches[]`), virtual `availableStock`.
- `InventoryReservation` (`order`, `product`, `productVariant`, `warehouse`, `quantity`, `referenceKey` unique, `status` reserved/released/consumed).
- `StockMovement` (ledger for every stock change).
- `Coupon` (code, type, value, minOrder, maxDiscount, usageLimit, oncePerUser, usedBy, expiresAt, isActive).
- `TaxConfiguration` (company, country/division/district, type, value, appliesTo, effective range, isActive).
- `SystemSetting` (typed key/value; canonical keys in `src/utils/systemSettings.js`).

---

## 6. Verification (Phase 6 tests)

`test/phase6-storefront.test.js` — covers:
- P6-T1 cart persists items + variant selector.
- P6-T2 coupon validated server-side (invalid/expired/min-order/once-per-user rejected).
- P6-T3 reserve-on-order reserves stock at creation.
- P6-T3A variant reservations retain the variant identity and initialize from variant stock.
- P6-T4 cancel releases reserved stock accurately.
- P6-T5 order snapshot immutable after product price change.
- P6-T6 multi-currency order stores currency + exchangeRate + originalPrice/displayPrice.
- P6-T7 guest checkout preserves customer shipping data (user null).
- P6-T8 reservation at order creation regardless of the legacy stock policy.
- P6-T9 cancellation releases reserved stock.
- P6-T12 delivery consumes reservation and reduces physical stock.

Run with: `TESTS_USE_MONGO_URL_TEST=true node --test --test-concurrency=1 test/phase6-storefront.test.js`
