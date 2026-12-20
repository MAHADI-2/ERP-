# PAYMENT_RULES.md

**Version:** v1.0 (Phase 7)
**Status:** Single Source of Truth — Payments lifecycle, idempotency, webhook security, multi-currency FX snapshot
**Business Model:** Single-Company Multi-Branch ERP + E-commerce (NOT marketplace)
**Last Updated:** 2026-11-17

---

## 1. Payment Methods

Supported methods (stored on `PaymentTransaction.method` and `Order.paymentMethod`):

| Method | Code | Use case |
|--------|------|----------|
| SSLCommerz | `SSLCOMMERZ` | Local online card/mobile-banking gateway (Bangladesh) |
| bKash | `BKASH` | Mobile wallet |
| Nagad | `NAGAD` | Mobile wallet |
| Card | `CARD` | Direct card (international/gateway) |
| International | `INTERNATIONAL` | Cross-border order with FX conversion |
| COD | `COD` | Cash on delivery — collected via courier settlement, NOT auto-paid |
| EMI | `EMI` | Equated monthly installments |

`Order.paymentMethod` enum: `COD`, `ONLINE`, `SSLCOMMERZ`, `BKASH`, `NAGAD`, `CARD`, `INTERNATIONAL`, `EMI`.

---

## 2. Payment State Machine

Each `PaymentTransaction` follows this lifecycle (each state processed AT MOST ONCE — idempotent):

```
Initiated (pending)
   │ gateway session created / payment attempt recorded
   ▼
Authorized (authorized)
   │ gateway/adapter accepted authorization
   ▼
Captured (captured)
   │ funds received; order.paymentStatus → "paid"; stock reserved if policy=on_payment
   ▼
Refunded (refunded)   ← only via Refund workflow (approved → completed)
```

Terminal/other states: `failed`, `cancelled`, `duplicate` (replay/already-processed).

**Rules:**
- A payment is processed AT MOST ONCE (unique `idempotencyKey` + atomic status claim).
- `capture()` is idempotent: a second capture on an already-captured attempt is a no-op; the exchange-rate snapshot is immutable and never overwritten.
- `createPaymentAttempt()` with an existing `idempotencyKey` returns the existing attempt (no duplicate).
- Failed/cancelled online payment releases reserved stock via `releaseOrderReservation()` (claims atomically, refuses paid/COD/delivered orders).
- Duplicate webhook callbacks are ignored (status `duplicate` → 409, no double charge).

---

## 3. Webhook Signature Verification

- `verifyWebhookSignature(payload, secret, signature)` uses HMAC-SHA256 + `timingSafeEqual` (constant-time, no timing leak).
- Returns `false` when: no secret configured, no signature, or signature mismatch.
- When a `webhookSecret` is configured, an invalid signature always rejects the webhook (401) — webhook replay/tamper protection.
- IPN handler (`POST /payment/ipn`) forwards `x-webhook-signature` header and `webhookSecret`.
- On first verified webhook: `signatureVerified = true`, `webhookReceivedAt`, `webhookPayload` stored immutably.

---

## 4. Multi-Currency & Exchange Rate (ZERO hardcoded rates)

Every payment attempt/order stores an FX snapshot captured at payment time, immutable thereafter:

| Field | Meaning |
|-------|---------|
| `currency` | Transaction currency (uppercase, e.g. `BDT`, `USD`) |
| `originalAmount` | Amount in transaction currency |
| `convertedAmount` | Amount in base currency (= original / exchangeRate) |
| `exchangeRate` | Rate at payment time (e.g. BDT per USD) |

Rules:
- `exchangeRate` captured once at payment/capture time; never changed afterwards.
- `originalAmount` and `convertedAmount` snapshotted immutably.
- No hardcoded currency, exchange rate, tax, or fee anywhere in request-handling logic. All thresholds via `SystemSetting` / config keys.
- Multi-currency order stores both `currency` + `exchangeRate` + `originalPrice`/`displayPrice` per item (Phase 6 ORDER_RULES.md).

---

## 5. Idempotency (each resource processed AT MOST ONCE)

| Resource | Idempotency key | Enforced by |
|----------|----------------|-------------|
| Payment attempt | `PaymentTransaction.idempotencyKey` (unique, sparse) | `createPaymentAttempt` returns existing |
| Payment capture | atomic status claim (`pending`/`authorized` → `captured`) | `capturePayment` |
| Webhook / collection | `online-collection:<paymentId>` | `FinancialTransaction` upsert |
| Sale recognition | `sale:<orderId>` | `FinancialTransaction` upsert (once) |
| COD settlement | `CodSettlement.idempotencyKey` (unique, sparse) | `createSettlement` / reconcile |
| COD collection ledger | `cod-settlement:<settlementId>` | `verifySettlement` (once) |
| Shipment | `Shipment.idempotencyKey` (unique, sparse) | `createShipment` returns existing |
| Refund | `Refund.idempotencyKey` (unique) | `createRefundRequest` returns existing |

Duplicate processing returns the existing resource / throws `duplicate` — never double-charges or double-creates ledger entries.

---

## 6. COD — Delivery ≠ Cash Collected

- Order delivery (`orderStatus: delivered`) does **NOT** mark a COD order as `paid`. `paymentStatus` stays `pending`.
- Cash is recognized ONLY when the courier settlement is verified through the COD settlement workflow (`CodSettlement` → `recordRemittance` → `verifySettlement` by ACCOUNTANT).
- Legacy `collectCodPayment()` endpoint refuses by design (409) — no out-of-band bookkeeping.
- Sales, Revenue, Cash Collection, and Profit are 4 SEPARATE figures (never conflated).

See `ORDER_RULES.md` (COD settlement) and `COURIER_INTEGRATION.md`.

---

## 7. Refund: Approved ≠ Completed (separate events, both audited)

- `Refund` lifecycle: `requested` → `approved` → `processing` → `completed` / `failed` / `rejected`.
- Approval authorizes; completion executes the payout. Approved is NOT completed.
- `FinancialTransaction` (type `refund`) created ONLY at `completed`, exactly once (idempotencyKey).
- Original exchange rate used for multi-currency refunds. Refund amount capped at amount paid + returned items value.

---

## 8. Verification (Phase 7 tests)

`test/phase7-payments.test.js` — 8 tests, 8 pass / 0 fail:
- P7-T1 payment state flow Initiated → Authorized → Captured + FX snapshot
- P7-T2 capture idempotent + exchange rate immutable
- P7-T3 multi-currency original + converted + exchange rate
- P7-T4 COD delivery does NOT auto-mark cash collected
- P7-T5 courier adapter failure throws exception (never silent fail)
- P7-T6 COD reconciliation matched / unmatched / disputed
- P7-T7 idempotency key prevents double payment-attempt creation
- P7-T8 webhook signature verification (valid/invalid/missing)

Run with: `TESTS_USE_MONGO_URL_TEST=true node --test --test-concurrency=1 test/phase7-payments.test.js`
