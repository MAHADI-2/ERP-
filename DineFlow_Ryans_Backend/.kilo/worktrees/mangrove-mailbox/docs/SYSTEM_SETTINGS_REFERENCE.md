# SYSTEM_SETTINGS_REFERENCE.md

**Version:** v1.0 (Phase 1)
**Status:** Single Source of Truth for system-setting config keys
**Business Model:** Single-Company Multi-Branch ERP + E-commerce (NOT marketplace)

## Overview

Every business threshold, approval limit, escalation window, feature flag, and
default is stored as a `SystemSetting` record (key/value, company-scoped) and
never hardcoded in request-handling logic. Canonical defaults are defined in
`src/utils/systemSettings.js` (`DEFAULT_SETTINGS`) and are seeded per company
via `ensureDefaultSettings(companyId)` — idempotent, never overwrites existing
rows.

Settings are editable through `PUT /api/v1/settings/:id` (requires
`settings.manage` permission) and readable via `GET /api/v1/settings` and
`GET /api/v1/settings/:companyId/:key` (requires `settings.view`).

## Canonical config keys

| Key | Type | Default | Category | Description |
|---|---|---|---|---|
| `approval.purchase.L1_MAX` | number | 100000 | approval | Branch manager can approve purchase requests up to this amount (base currency) |
| `approval.purchase.L2_MAX` | number | 500000 | approval | Business owner approval required above L1_MAX up to this amount |
| `approval.refund.L1_MAX` | number | 50000 | approval | Branch manager can approve refunds up to this amount |
| `approval.refund.L2_MAX` | number | 200000 | approval | Accountant/owner approval required above L1_MAX up to this amount |
| `approval.stock.L1_PERCENT` | number | 10 | approval | Warehouse manager can adjust stock up to this % of current balance |
| `approval.stock.L2_PERCENT` | number | 25 | approval | Branch manager approval required above L1_PERCENT up to this % |
| `approval.campaign.L1_DISCOUNT` | number | 20 | approval | Branch manager can approve campaigns up to this discount % |
| `approval.expense.L1_MAX` | number | 25000 | approval | Branch manager can approve expenses up to this amount |
| `approval.expense.L2_MAX` | number | 100000 | approval | Accountant approval required above L1_MAX up to this amount |
| `escalation.purchase.HOURS` | number | 24 | escalation | Hours before a pending purchase request escalates to the next approver |
| `escalation.refund.HOURS` | number | 24 | escalation | Hours before a pending refund escalates to the next approver |
| `escalation.stock.HOURS` | number | 24 | escalation | Hours before a pending stock adjustment escalates |
| `escalation.campaign.HOURS` | number | 24 | escalation | Hours before a pending campaign escalates |
| `feature.international.enabled` | boolean | true | feature | Enable international (non-Bangladesh) orders |
| `feature.cod.enabled` | boolean | true | feature | Enable cash-on-delivery payment method |
| `feature.emi.enabled` | boolean | false | feature | Enable EMI payment method |
| `order.autoCancelMinutes` | number | 30 | order | Minutes after which an unpaid online order is auto-cancelled and stock released |
| `order.returnWindowDays` | number | 7 | order | Default return window in days from delivery |
| `shipping.insideDhaka` | number | 60 | shipping | Default shipping fee inside Dhaka (base currency) |
| `shipping.outsideDhaka` | number | 120 | shipping | Default shipping fee outside Dhaka (base currency) |
| `shipping.freeAbove` | number | 50000 | shipping | Free shipping threshold (base currency) |

## Security config keys

| Key | Type | Default | Category | Description |
|---|---|---|---|---|
| `security.password.minLength` | number | 8 | security | Minimum password length for customer and employee accounts |
| `security.password.requireUppercase` | boolean | true | security | Require at least one uppercase letter in passwords |
| `security.password.requireLowercase` | boolean | true | security | Require at least one lowercase letter in passwords |
| `security.password.requireDigit` | boolean | true | security | Require at least one digit in passwords |
| `security.password.requireSymbol` | boolean | false | security | Require at least one symbol in passwords |
| `security.session.jwtExpiresIn` | string | "7d" | security | JWT access token expiry (e.g. `7d`, `24h`) |
| `security.session.refreshRotation` | boolean | true | security | Rotate refresh tokens on each use (refresh token reuse detection) |
| `security.rateLimit.enabled` | boolean | true | security | Enable express-rate-limit on API routes |

## Audit config keys

| Key | Type | Default | Category | Description |
|---|---|---|---|---|
| `audit.log.retentionDays` | number | 365 | audit | Days to retain audit log entries before cleanup |
| `audit.log.immutable` | boolean | true | audit | Audit log entries are append-only; edit/delete routes must not exist |

## Stock config keys

| Key | Type | Default | Category | Description |
|---|---|---|---|---|
| `stock.policy` | string | "on_order" | stock | When to reserve stock: `on_order` (at order placement) or `on_payment` (at payment receipt) |
| `stock.allowNegative` | boolean | false | stock | Allow stock to go negative (override safety check) |
| `stock.lowStockThreshold` | number | 5 | stock | Default low stock alert threshold (units) |

## Currency config keys

| Key | Type | Default | Category | Description |
|---|---|---|---|---|
| `order.defaultCurrency` | string | "BDT" | currency | Default display currency for orders |

## How values are resolved

`getSettingValue(companyId, key, fallback)`:
1. Looks up the active `SystemSetting` row for `{ company, key, isActive: true }`.
2. Coerces the stored `Mixed` `value` to the declared `type`
   (`string`/`number`/`boolean`/`json`).
3. Returns `fallback` when no row exists (never throws).

`getSettingRequired(companyId, key)`: same as above but throws `409` when the
row is missing — used for settings a workflow cannot run without.

## No-hardcoded rule

Logic must not contain hardcoded thresholds, tax rates, exchange rates, or
approval limits. Examples of compliant access:

- Approval: read `approval.purchase.L1_MAX` before allowing a branch manager to
  approve a purchase request.
- Tax: resolve rate from `TaxConfiguration` (country/division/district), never
  a hardcoded percent.
- Shipping: read `shipping.insideDhaka`/`shipping.outsideDhaka`/`shipping.freeAbove`
  via `pricingService.getShippingConfig`.
- Feature flags: read `feature.*.enabled` before enabling international/COD/EMI.

## API endpoints

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/api/v1/settings` | `settings.view` | List company settings (paginated) |
| GET | `/api/v1/settings/:companyId/:key` | `settings.view` | Get a single typed setting |
| POST | `/api/v1/settings` | `settings.manage` | Create a setting |
| PUT | `/api/v1/settings/:id` | `settings.manage` | Update a setting |
| DELETE | `/api/v1/settings/:id` | `settings.manage` | Delete a setting |
| GET | `/api/v1/settings/defaults` | `settings.view` | Canonical typed defaults reference |
| POST | `/api/v1/settings/:companyId/ensure-defaults` | `settings.manage` | Idempotently seed missing defaults |

## Database model

`src/model/SystemSetting.js`:
- `company` (ref Company, required, indexed)
- `key` (required, indexed)
- `value` (Mixed, required)
- `type` (string|number|boolean|json, default "string")
- `category`, `description`, `isEditable` (default true), `isActive` (default true)
- Unique index `{ company, key }`

## Migration

`scripts/migrate-phase1.js`:
- `runMigration()` — ensures a default company exists, backfills `company` (and
  `branch` for Warehouse) on existing Warehouse/Product/Order records that lack
  them, and seeds canonical default SystemSetting rows. Logs changes to
  `MigrationLog` for reversibility.
- `rollbackMigration()` — unsets the backfilled `company`/`branch` values and
  removes the seeded default settings for the migrated company, then clears the
  migration log. Reversible and data-preserving.
