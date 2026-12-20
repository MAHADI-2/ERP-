# OPERATIONS_RUNBOOK.md

**Version:** v1.0 (Phase 10 — Production Hardening & Go-Live)
**Status:** Single Source of Truth — Incident Response, Rollback, Backup
**Business Model:** Single-Company Multi-Branch ERP + E-commerce (NOT marketplace)
**Last Updated:** 2026-11-17

---

## 1. Overview

This runbook covers day-2 operations for the DineFlow / Ryans backend: incident response, rollback, backup/restore, background jobs, and health checks. It is intended for the platform operations team (SUPER_ADMIN / operations-manager scope).

**Service entry point:** `src/index.js` — connects to MongoDB, starts background jobs, then listens on `config.port` (default 5000).

**Config validation:** `src/config.js` runs `validateConfig()` at import time. In production (`NODE_ENV=production`), a missing `MONGO_URL`, weak `JWT_SECRET` (<32 chars or known-weak value), missing `CLIENT_URL`/`SERVER_URL`, or missing `CORS_ORIGINS` causes `process.exit(1)` (fail closed). Secrets are never logged or returned.

---

## 2. Environment variables (required)

| Variable | Purpose | Required in production |
|---|---|---|
| `MONGO_URL` | Runtime MongoDB connection string | Yes |
| `MONGO_URL_TEST` | Test MongoDB (must differ from MONGO_URL) | Yes (tests only) |
| `JWT_SECRET` / `SECRET_PASS` | JWT signing secret (>= 32 chars, not weak) | Yes |
| `JWT_EXPIRES_IN` | Access token expiry (default `7d`) | No |
| `CLIENT_URL` | Frontend origin | Yes |
| `SERVER_URL` | Backend origin (used in payment callbacks) | Yes |
| `CORS_ORIGINS` | Comma-separated allowed CORS origins | Yes |
| `RESEND_API_KEY` | Email provider (Resend) | No (email OTP degraded gracefully) |
| `MAIL_FROM` | From address for email | No |
| `SSLCZ_STORE_ID`, `SSLCZ_STORE_PASSWD` | SSLCommerz online payment credentials | Yes (if online payments enabled) |
| `SSLCZ_IS_LIVE` | `true` for live, `false`/unset for sandbox | Yes |
| `NODE_ENV` | `production` / `development` | Yes |
| `PORT` | HTTP listen port (default 5000) | No |
| `DISABLE_RATE_LIMIT` | `true` to disable rate limiting (tests only) | No (must be unset in prod) |
| `RATE_LIMIT_STAFF_MAX` | Staff read budget per 15 min (default 3000) | No |

Never commit `.env`. All secrets live in `.env` / the deployment secret store.

---

## 3. Start / stop

### Start (production)
```bash
cd backend
npm install --production
npm start            # runs src/index.js
```

The app:
1. Connects to `MONGO_URL`.
2. Calls `startBackgroundJobs()` — starts the **auto-expire job** (cancels unpaid online orders past `order.autoCancelMinutes`, runs every 5 minutes).
3. Listens on `PORT`.

### Stop
Send `SIGTERM` to the process. The auto-expire interval is cleared via `stopAutoExpireJob()` if invoked.

### Health check
```bash
curl http://localhost:5000/
# => { status: "success", message: "Ryans Full Backend API running" }
```

---

## 4. Background jobs

| Job | File | Trigger | Purpose |
|---|---|---|---|
| Auto-expire unpaid online orders | `src/PaymentService&controller/paymentService.js` (`startAutoExpireJob` / `runAutoExpireOnce`) | `setInterval` every 5 min + once on boot | Cancels pending online orders older than `config.approval...` → actually `order.autoCancelMinutes`, releases stock |
| Low stock alert | `src/InventoryService&controller/inventoryController.js` (`lowStockAlerts`) | On-demand via `GET /inventory/low-stock` | Lists products below `stock.lowStockThreshold` per warehouse |
| SLA tracking | `src/SupportTicketService&controller/supportTicketService.js` | On ticket update/resolve | Records `firstResponseAt`, `resolutionDate`, `slaBreached` from `sla.responseMinutes` / `sla.resolutionMinutes` |

No job starts as an import side effect of `app.js` (avoids booting jobs in tests and every worker). Jobs start only from `src/index.js` after the DB connection is ready.

---

## 5. Migrations (reversible, data-preserving)

Migration scripts live in `scripts/`. Each is **up/down** reversible and preserves all existing data (only additive/backfill changes; never overwrites an already-populated field).

| Script | Purpose | Usage |
|---|---|---|
| `scripts/migrate-phase1.js` | Enterprise Foundation: backfill `company`/`branch` on Warehouse/Product/Order; seed default `SystemSetting` rows; log to `MigrationLog` | `node scripts/migrate-phase1.js` (up) / `down` (rollback) |
| `scripts/migrate-phase2.js` | Employee Management & RBAC: backfill `status`/`roles[]` on users; map legacy roles | `node scripts/migrate-phase2.js` (up) / `down` (rollback) |
| `scripts/migrate-order-status-history.js` | Copy embedded order status events to `OrderStatusHistory`, then unset the embedded array | `node scripts/migrate-order-status-history.js` (requires MongoDB replica set) |
| `scripts/migrate-inventory-reservation-variant-index.js` | Replace the legacy reservation uniqueness index with the variant-aware index | `node scripts/migrate-inventory-reservation-variant-index.js` |
| `scripts/create-admin.js` | Create the first Super Admin (only if none exists) | `npm run create-admin` |

**Migration log:** Each migration writes to a `MigrationLog` collection (version, model, recordId, fields, createdAt) with a unique index `{version, model, recordId}`, enabling exact rollback of backfilled values.

**Before running a migration in production:** take a database snapshot (see §6).

---

## 6. Backup / restore

MongoDB is the system of record. Back up with `mongodump`, restore with `mongorestore`.

### Backup
```bash
mongodump --uri="$MONGO_URL" --out=/backups/$(date +%F)
```

### Restore (to a fresh/empty database)
```bash
mongorestore --uri="$MONGO_URL" /backups/2026-11-17/
```

### Verify restore
```bash
mongosh "$MONGO_URL" --eval "db.getCollectionNames()"
```
Expected collections include: `users`, `orders`, `products`, `inventory`, `financialtransactions`, `auditlogs`, `codsettlements`, `returns`, `refunds`, `systemsettings`, `migrationlog`, ...

**Retention:** Audit log retention is governed by `audit.log.retentionDays` (default 365). Cleanup is not automated by the application — ops must schedule purge of `auditlogs` older than the retention window if required by policy.

---

## 7. Incident response

### P1 — Service down / not responding
1. Check process: `ps aux | grep node` (or your process manager).
2. Check logs: `stdout`/`stderr` of the `npm start` process.
3. Check DB connectivity: `mongosh "$MONGO_URL" --eval "db.runCommand({ping:1})"`.
4. Restart the service; confirm `GET /` returns 200.

### P2 — Authentication / JWT failures
1. Confirm `JWT_SECRET` is set and >= 32 chars (`config.js` rejects weak secrets at boot).
2. Confirm `NODE_ENV=production` isn't causing `process.exit(1)` on a weak/missing secret.
3. Confirm `CORS_ORIGINS` includes the frontend origin (CORS preflight failures look like auth failures in browsers).

### P3 — Online payments failing (SSLCommerz)
1. Confirm `SSLCZ_STORE_ID` / `SSLCZ_STORE_PASSWD` are set.
2. Confirm `SSLCZ_IS_LIVE` matches the store environment (sandbox vs live).
3. Webhook signature verification is enforced on `POST /api/payment/ipn` when a secret is configured — invalid signatures return 401.
4. Check `paymentTransactions` with `status: "pending"` / `"authorized"` for stuck attempts.

### P4 — COD cash not collected after delivery
1. Confirm delivery set `orderStatus: "delivered"` but `paymentStatus` stays `"pending"` (by design — delivery ≠ cash collected).
2. Reconcile via `POST /cod-settlements/reconcile` (CSV upload) → matched / unmatched / disputed.
3. ACCOUNTANT verifies via `POST /cod-settlements/:id/verify` → `paymentStatus: collected`.

### P5 — Data integrity / wrong branch-scoped data
1. Confirm `EmployeeAssignment` records are active and effective-dated (`activeFrom`/`activeTo`/`isActive`).
2. Confirm the user's `role` and `company`/`branch`/`warehouse` assignments.
3. Scope is enforced in DB queries via `employeeWarehouseFilter` / `assertWarehouseAccess` / `assertRegionalScope` — never trusted from client IDs.

### P6 — Audit log tampering suspected
1. Audit log is **append-only**: there are no `PATCH/PUT/DELETE /audit-logs/:id` routes (attempted edits return 404).
2. Review `auditlogs` for `action`, `entity`, `entityId`, `changes.before`/`changes.after`, `ip`, `userAgent`, `createdAt`.
3. `audit.log.immutable` is `true` and not editable.

---

## 8. Rollback

### Code rollback
Revert to the previous deployed commit and restart the service.

### Database rollback (migration)
Each migration script supports `down`:
```bash
node scripts/migrate-phase1.js down   # reverts phase1 backfill + seeded settings
node scripts/migrate-phase2.js down   # reverts phase2 status/roles backfill
```
Migration down operations unset backfilled fields and remove seeded settings for the migrated company, then clear the `MigrationLog` for that version. Data that existed before the migration is never deleted.

### Config rollback
`SystemSetting` edits are audited. To revert a setting, `PUT /api/v1/settings/:id` back to the prior value (SUPER_ADMIN / `settings.manage` only). The prior value is recoverable from the audit log (`changes.before`).

---

## 9. Monitoring & logging

- **Request logging:** `morgan("dev")` logs every HTTP request.
- **Error logging:** The global error handler logs stack traces for 500 errors (`console.error`); clients receive only a generic message in production.
- **Job errors:** Auto-expire job errors are logged via `console.error` and do not crash the job.
- **Audit log:** Every state-changing operation writes an `AuditLog` entry (who, when, what, before, after, IP, reference). Writes are non-fatal (a logging failure never blocks the business action).
- **No built-in metrics endpoint.** Ops should wrap the service with their own uptime/latency/metrics probe (e.g., hitting `GET /` every minute).

---

## 10. Security posture (hardening applied)

- **Helmet** secure HTTP headers (CSP, referrer policy, cross-origin resource policy).
- **CORS allowlist:** only `CORS_ORIGINS` + `http://localhost:{5173,3000}` + SSLCommerz webhook host; credentials enabled.
- **Rate limiting:** auth endpoints (20/15min/IP), payment endpoints (30/15min/IP), staff read budget (3000/15min), anonymous API budget. Disabled only via `DISABLE_RATE_LIMIT` (tests only).
- **Body limits:** JSON/url-encoded bodies capped at 1 MB.
- **File upload validation:** multer `fileFilter` (images only for avatar) + 5 MB size limit; CSV via memory storage.
- **JWT secret policy:** >= 32 chars, not a known-weak value; fail-closed in production.
- **No secrets in code:** all secrets via `.env` / config; never logged or echoed.
- **Audit log append-only:** no edit/delete routes; `audit.log.immutable = true` (not editable).
- **Passwords:** bcrypt (salt 10), `select: false` (never returned in queries).
- **Rate limit disabled only in tests** (`DISABLE_RATE_LIMIT=true`); must be unset in production.

---

## 11. Escalation contacts (configure per deployment)

| Incident | Owner | Channel |
|---|---|---|
| Service down | Platform on-call | PagerDuty / Slack #ops |
| DB corruption | DBA / MongoDB admin | On-call |
| Payment/webhook issues | Finance lead + Platform | Email + Slack |
| Security / suspected breach | Security lead + SUPER_ADMIN | Immediate |
