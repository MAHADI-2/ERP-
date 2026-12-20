# COURIER_INTEGRATION.md

**Version:** v1.0 (Phase 7)
**Status:** Single Source of Truth — Courier adapters, shipment booking/tracking, status sync → Order state, COD settlement
**Business Model:** Single-Company Multi-Branch ERP + E-commerce (NOT marketplace)
**Last Updated:** 2026-11-17

---

## 1. Courier Adapter Pattern

Courier integrations live in `src/CourierService&controller/courierService.js` and follow the adapter pattern:

- `CourierAdapter` (base): `bookShipment(shipmentData)`, `trackShipment(trackingNumber)`, `updateStatus(trackingNumber, status)`.
- `ApiAdapter` (base): extends `CourierAdapter`; asserts required env vars (`requiredEnvVars`) before any call; throws `AppError` (503) when provider not configured.
- Concrete adapters: `PathaoAdapter`, `SteadfastAdapter`, `RedXAdapter`, `InternationalAdapter`, `ManualAdapter`.
- `getAdapter(provider)`: resolves by provider name (`pathao`/`steadfast`/`redx`/`international`/`manual`), falling back to `provider.type` (`api`/`manual`).

Providers are stored in `CourierProvider` (`name`, `type`, `requiredEnvVars[]`, `isActive`, `supportsCOD`, `supportsTracking`).

---

## 2. Adapter Failure — Never a Silent Fail

Every adapter method:
- Throws `AppError` when the provider is not configured (missing `requiredEnvVars`) — HTTP 503.
- Throws `AppError` (501) when the provider API call is not implemented.
- `createShipment()` propagates the adapter error — never swallows it, never creates a fake tracking number.

Example: Pathao with no `PATHAO_API_KEY` → `createShipment()` throws `Pathao is not configured (missing env vars: PATHAO_API_KEY)` (503).

---

## 3. Shipment Lifecycle

`createShipment({ orderId, courierProviderId, warehouseId, trackingNumber, codAmountExpected }, actor)`:

1. Validates order is payable/deliverable, warehouse assigned, courier active.
2. Resolves adapter via `getAdapter(provider)`.
3. For `manual` providers: generates `TRK-<timestamp>` tracking number if none supplied.
4. For `api` providers: calls adapter `bookShipment()` (throws if not configured/implemented).
5. Creates `Shipment` with `idempotencyKey` (unique, sparse) — idempotent per order.
6. Links `Shipment` to `Order`; sets `codAmountExpected`.

`updateShipmentStatus(shipmentId, { status, note }, actor)`:
- Status machine: `booked` → `picked-up` → `in-transit` → `out-for-delivery` → `delivered` / `failed-delivery` / `returned-to-origin`.
- On `delivered`: calls `orderService.updateStatus(orderId, { status: "delivered" })` → order `orderStatus: delivered`, `deliveredAt` set, stock finalized.
- **Crucial:** Delivery does NOT mark COD as paid. `paymentStatus` stays `pending` until COD settlement is verified.
- On `failed-delivery`: increments `failedDeliveryCount`, records reason; can retry (`out-for-delivery`) or cancel.

---

## 4. Tracking Number + Status Sync

- `Shipment.trackingNumber` (unique) + `courierReference` (provider reference).
- `trackShipment(trackingNumber)`: delegates to adapter; returns `{ status, trackingNumber, estimatedDelivery, events[] }`.
- Status sync updates `Shipment.status` and propagates to `Order.orderStatus` (via `orderService.updateStatus`).
- Audit logged: `shipment.book`, `shipment.track`, `shipment.status.change`.

---

## 5. Delivery Status → Order State Mapping

| Shipment status | Order.orderStatus | Notes |
|-----------------|-------------------|-------|
| booked | ready-for-dispatch | |
| picked-up | shipped | |
| in-transit | out-for-delivery | |
| delivered | delivered | stock finalized; COD paymentStatus stays pending |
| failed-delivery | failed-delivery | retry or cancel |
| returned-to-origin | returned | refund flow if COD collected |

---

## 6. COD Settlement (courier cash)

See `ORDER_RULES.md` Section 6 and `PAYMENT_RULES.md` Section 6:

1. Delivery Coordinator creates `CodSettlement` for delivered COD order (`settlement: pending`).
2. Courier remits cash (`recordRemittance` → `remittance-pending`).
3. ACCOUNTANT verifies remittance against delivery proof + order total (`verifySettlement` → `verified`).
4. ACCOUNTANT records collection ledger exactly once (idempotent) → `settled`; `paymentStatus: collected`.
5. Delivery ≠ cash collected; unpaid COD never counts as collected revenue.
6. Reconciliation (CSV upload): matched / unmatched / disputed; disputed + unmatched go to exception queue for BUSINESS_OWNER.
7. Sales, Revenue, Cash Collection, Profit = 4 SEPARATE figures.

---

## 7. Verification (Phase 7 tests)

`test/phase7-payments.test.js`:
- P7-T5: courier adapter failure throws exception (Pathao unconfigured → 503, never silent fail).
- P7-T4: COD delivery does NOT auto-mark cash collected (paymentStatus stays pending).
- P7-T6: COD settlement reconciliation matched / unmatched / disputed.

Run with: `TESTS_USE_MONGO_URL_TEST=true node --test --test-concurrency=1 test/phase7-payments.test.js`
