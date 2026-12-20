# PRICING_RULES.md

**Version:** v1.0 (Phase 3)
**Status:** Single Source of Truth — Pricing Service Logic
**Business Model:** Single-Company Multi-Branch ERP + E-commerce (NOT marketplace)
**Last Updated:** 2026-11-16

---

## 1. Overview

The `PricingService` (`src/PricingService&controller/pricingService.js`) is the single source of truth for all pricing logic in the system. Cart, checkout, order creation, and admin pricing preview all call this module. **No hardcoded currency rates or tax amounts exist anywhere in request-handling logic.** Every value comes from `SystemSetting`, `TaxConfiguration`, `ShippingZone`, or product/variant records.

---

## 2. Product Price Resolution

### 2.1 `resolveSellingPrice({ product, variant, customerGroup, country, session })`

Resolves the selling price for a product variant given the pricing context.

**Resolution order (most specific wins):**

| Priority | Source | Setting Key | Description |
|----------|--------|-------------|-------------|
| 1 | Customer-group promotional price | `promo.<group>.<sku>` | Active promo for a specific customer group + SKU |
| 2 | Customer-group base price override | `customer-group.<group>.<sku>` | Base price override for a customer group |
| 3 | Product variant selling price | `variant.price` | Variant-level selling price |
| 4 | Product base selling price | `product.price` | Product-level selling price |

**Wholesale override:** When `customerGroup === "wholesale"` and the variant/product has a `wholesale` price > 0, the wholesale price is used.

**Returns:**
```json
{
  "sellingPrice": 1000,
  "compareAtPrice": 1200,
  "cost": 600,
  "marginPercent": 66.67,
  "source": "variant"
}
```

**`source` values:** `"customer-group-promo"`, `"customer-group"`, `"variant"`, `"product"`

---

## 2.2 Currency Conversion

### `convertCurrency({ amount, fromCurrency, toCurrency, exchangeRate, session })`

Converts an amount from one currency to another. **Original and converted values are stored separately** — never mixed.

**Exchange rate resolution order:**
1. `exchangeRate` parameter (if provided and > 0)
2. `SystemSetting` key `currency.<FROM>_<TO>` (e.g., `currency.USD_BDT`)
3. Fallback parity (rate = 1) — only when no config exists

**Same-currency shortcut:** `fromCurrency === toCurrency` → rate = 1, source = `"same-currency"`

**Returns:**
```json
{
  "originalAmount": 1000,
  "originalCurrency": "BDT",
  "convertedAmount": 8.3,
  "convertedCurrency": "USD",
  "exchangeRate": 0.0083,
  "exchangeRateSource": "provided"
}
```

**No hardcoded rates:** All exchange rates come from `SystemSetting` or the caller. Missing config defaults to rate = 1.

---

## 2.3 Line Item Total

### `computeLineItemTotal({ unitPrice, qty, tax, currency, exchangeRate, targetCurrency })`

Computes the final payable amount for a line item including tax.

**Tax computation** uses `computeTax(baseAmount, tax)`:
- **Percent (exclusive):** `amount = base * rate / 100`
- **Percent (inclusive):** `amount = base * rate / (100 + rate)` (tax portion extracted from inclusive total)
- **Fixed:** `amount = value`

**Returns:**
```json
{
  "lineSubtotal": 2000,
  "qty": 2,
  "unitPrice": 1000,
  "taxRate": 5,
  "taxAmount": 100,
  "taxInclusive": false,
  "lineTotal": 2100,
  "currency": "BDT"
}
```

When `targetCurrency` differs from `currency`, a `currencyInfo` object is included with the conversion result.

---

## 2.4 Totals Calculation

### `calculateTotals({ items, discount, shippingFee })`

Shared by cart, checkout preview, and order creation. Server-side validation ensures every line has a positive integer quantity and finite unit price.

**Returns:**
```json
{
  "subtotal": 3500,
  "discount": 100,
  "shippingFee": 60,
  "total": 3460
}
```

**Discount is capped at subtotal.** Shipping fee is non-negative.

---

## 2.5 Tax Resolution

### `getApplicableTax({ company, country, division, district }, appliesTo, targetId, session)`

Resolves the active `TaxConfiguration` for a destination.

**Resolution order (most specific wins):**
1. District-specific (no division filter)
2. Division-specific
3. Country-specific
4. Catch-all (no geo filter)

Returns `null` when no applicable tax is configured (tax = 0). **No tax rate is hardcoded.**

---

## 2.6 Shipping

### `getShippingFee({ district, city, division }, subtotal, session)`

Resolves the shipping fee for a destination.

**Resolution order:**
1. Subtotal >= free-shipping threshold → 0
2. `ShippingZone` matching destination district
3. `ShippingZone` matching destination division
4. `SystemSettings` `shipping.insideDhaka` / `shipping.outsideDhaka`

**All values come from `SystemSetting` or `ShippingZone` — no hardcoded shipping constants.**

Setting keys:
- `shipping.insideDhaka` (default 60)
- `shipping.outsideDhaka` (default 120)
- `shipping.freeAbove` (default 50000)

---

## 2.7 Validation

### `validatePrice(value, fieldName)`

Validates that a value is a finite number >= 0. Rejects `null`, `undefined`, `""`, negative numbers, and non-numeric strings.

### `validateSku(sku)`

Validates that a SKU is a non-empty string.

---

## 3. Database Fields

### Product (`src/model/Product.js`)

| Field | Type | Description |
|-------|------|-------------|
| `price` | Number (required, min 0) | Base selling price |
| `compareAt` | Number (min 0) | Compare-at / MSRP price |
| `wholesale` | Number (min 0) | Wholesale price |
| `discountPrice` | Number (min 0) | Discounted price |
| `purchaseCost` | Number (min 0) | Cost price |
| `sku` | String (unique, sparse) | Product SKU |
| `barcode` | String (unique, sparse) | Product barcode |
| `status` | Enum | draft / pending-approval / approved / published / rejected / archived / suspended |
| `company` | ObjectId (ref Company) | Company ownership (company-wide, not branch-scoped) |

### Product Variant (`src/model/ProductVariant.js`)

| Field | Type | Description |
|-------|------|-------------|
| `sku` | String (unique, sparse) | Variant SKU (unique per variant) |
| `barcode` | String (unique, sparse) | Variant barcode (unique per variant) |
| `price` | Number (required, min 0) | Variant selling price |
| `compareAt` | Number (min 0) | Variant compare-at price |
| `wholesale` | Number (min 0) | Variant wholesale price |
| `purchaseCost` | Number (min 0) | Variant cost price |
| `stock` | Number (min 0) | Variant stock level |
| `attributes` | Map | Variant attributes (e.g., RAM: "16GB", Color: "Black") |

### Order Item Snapshot (`src/model/Order.js`)

Order items store a snapshot at checkout: `name`, `sku`, `price`, `purchaseCost`, `currency`, `exchangeRate`, `originalPrice`, `displayPrice`, `taxRate`, `taxAmount`, `taxInclusive`. **Price changes do NOT rewrite historical order prices.**

---

## 4. Business Rules

1. **Product creation does NOT increase stock.** Stock is managed separately via `Inventory` / `StockMovement`.
2. **Price changes do NOT rewrite historical order prices.** Order items store immutable snapshots.
3. **No duplicate SKUs.** Unique indexes on `Product.sku`, `ProductVariant.sku`, `Product.barcode`, `ProductVariant.barcode`. Application-level validation also checks before write.
4. **Publishing requires `product.approve` permission.** Only after `product.approve` can `product.publish` be called.
5. **All prices are config-driven.** No hardcoded currency rates, tax amounts, or shipping fees.
6. **Products are company-wide.** `company` ref on Product; not branch-scoped.

---

## 5. API Endpoints

| Method | Path | Permission | Description |
|--------|------|------------|-------------|
| POST | `/api/v1/products` | `product.create` | Create product (draft status) |
| PUT | `/api/v1/products/:id` | `product.publish` | Update product |
| DELETE | `/api/v1/products/:id` | `product.archive` | Delete product |
| POST | `/api/v1/products/:id/submit-for-approval` | `product.approve` | Submit for approval |
| POST | `/api/v1/products/:id/approve` | `product.approve` | Approve product |
| POST | `/api/v1/products/:id/publish` | `product.publish` | Publish product |
| POST | `/api/v1/products/:id/reject` | `product.approve` | Reject product |
| POST | `/api/v1/products/:id/archive` | `product.archive` | Archive product |
| POST | `/api/v1/products/:id/suspend` | `product.archive` | Suspend product |
| POST | `/api/v1/products/:id/reactivate` | `product.archive` | Reactivate product |
| GET | `/api/v1/products` | — | List products (public catalog) |
| GET | `/api/v1/products/:idOrSlug` | — | Get product detail (public) |
| GET | `/api/v1/products/shipping-quote` | — | Get shipping quote |
| GET | `/api/v1/products/shipping-config` | — | Get shipping config |
