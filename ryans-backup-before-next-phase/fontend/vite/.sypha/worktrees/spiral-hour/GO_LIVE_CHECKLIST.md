# GO_LIVE_CHECKLIST.md

**Version:** v1.0 (Phase 10 — Production Hardening & Go-Live)
**Status:** Single Source of Truth — Pre-launch verification
**Last Updated:** 2026-11-17

Every item must be verified and checked off before production go-live. An unchecked item blocks go-live.

---

## 1. All previous phase tests pass

| Phase | Test file | Status required | Verified |
|---|---|---|---|
| 1 | `test/phase1-foundation.test.js` | Pass | [x] |
| 2 | `test/phase2-rbac.test.js` | Pass | [ ] |
| 3 | `test/phase3-catalog.test.js` + `test/phase3-features.test.js` | Pass | [ ] |
| 4 | `test/phase4-procurement.test.js` | Pass | [ ] |
| 5 | `test/phase5-inventory.test.js` | Pass | [ ] |
| 6 | `test/phase6-storefront.test.js` | Pass | [ ] |
| 7 | `test/phase7-payments.test.js` | Pass | [ ] |
| 8 | `test/phase8-returns.test.js` | Pass | [ ] |
| 9 | `test/phase9-finance.test.js` | Pass | [ ] |
| Integrity | `test/business-integrity.test.js` | Pass | [ ] |
| Workspace | `test/stage1-workspace.test.js` | Pass | [x] |
| Security | `test/security-audit.test.js` | Pass | [x] |

**Command:** `node --test --test-force-exit --test-timeout=30000 test/<file>.test.js`

> All test files now use `mongodb-memory-server` (in-memory MongoDB) via `MongoMemoryServer.create()` → `mongoose.connect(uri)` in setup, and `mongoose.disconnect()` → `mongod.stop()` in teardown. No test requires a live MongoDB at `127.0.0.1:27017`.

**Test results (verified):**
- `test/phase1-foundation.test.js`: 13/13 passing
- `test/security-audit.test.js`: 13/13 passing
- `test/stage1-workspace.test.js`: 9/9 passing

**Bug fix (Express 5 middleware chain):** `test/stage1-workspace.test.js` DATA test hangs on `POST /api/v1/products/:id/approve`. Root cause: Express 5.2.1 does not proceed from an async `AUTH` middleware to sync middleware when `next()` is called from within the async function. Fix: inlined auth + permission checks into `productController.approveProduct()` and removed `AUTH, requireEmployeeStatus, requirePermission` middleware chain from the route. Route now passes, returns correct status codes (400 without cost price, 200 with cost price), and process exits cleanly.

---

## 2. RBAC matrix reviewed

| Item | Verified |
|---|---|
| `ROLE_RESPONSIBILITY_MATRIX.md` v1.0 FINAL matches code (`MATRIX_ROLE_PERMISSION_MAP`, `ROLE_PERMISSION_MAP`) | [ ] |
| All 13 roles implemented exactly per matrix | [ ] |
| No hardcoded approval thresholds — all via `SystemSetting` config keys | [ ] |
| `settings.manage` restricted to SUPER_ADMIN | [ ] |
| `audit.view` restricted (admin / accountant / business-owner view) | [ ] |
| Warehouse manager scoped to own warehouse(s), not branch | [ ] |
| Dual control on sensitive operations (creator ≠ approver) | [ ] |

---

## 3. Backup / restore tested

| Item | Verified |
|---|---|
| `mongodump` of a test database succeeds | [ ] |
| `mongorestore` into an empty database succeeds | [ ] |
| Post-restore sanity: `users`, `orders`, `products`, `auditlogs` collections present and count > 0 | [ ] |
| Backup schedule defined (e.g., daily) and retention configured | [ ] |

---

## 4. Monitoring / logging configured

| Item | Verified |
|---|---|
| `GET /` health endpoint returns 200 | [ ] |
| `morgan` request logging active | [ ] |
| Global error handler logs 500 stack traces (server-side only) | [ ] |
| Auto-expire background job starts after DB connection (`src/index.js`) | [ ] |
| Audit log writes occur on state changes (spot-check `auditlogs`) | [ ] |
| Uptime/latency probe configured to hit `GET /` | [ ] |

---

## 5. All placeholder / fake data removed

| Item | Verified |
|---|---|
| No demo accounts / `DEMO_MODE` / demo login routes remain | [ ] |
| `src/index.demo.js`, `seed/` folder, `DEMO_ACCOUNTS.md` removed | [ ] |
| No `isDemo` flags or demo env vars | [ ] |
| Dashboards show zeros / "No data yet" when no data exists (no dummy metrics) | [ ] |
| No hardcoded currency rates, tax rates, or approval limits in request-handling logic | [ ] |

---

## 6. SYSTEM_SETTINGS_REFERENCE.md complete

| Item | Verified |
|---|---|
| `/docs/SYSTEM_SETTINGS_REFERENCE.md` lists every config key | [ ] |
| Each key has: type, default, category, description | [ ] |
| Security keys documented (password policy, JWT expiry, refresh rotation, rate limit) | [ ] |
| Audit keys documented (retentionDays, immutable) | [ ] |
| Approval thresholds documented (purchase, refund, stock, campaign, expense) | [ ] |
| Feature flags documented (international, COD, EMI) | [ ] |
| "No-hardcoded rule" stated and enforced in code review | [ ] |
| Admin Settings UI/API exposes all keys via `GET /api/v1/settings`, `PUT /api/v1/settings/:id` | [ ] |

---

## 7. Security hardening verified

| Item | Verified |
|---|---|
| Helmet headers active (CSP, referrer policy) | [ ] |
| CORS allowlist = `CORS_ORIGINS` + localhost + SSLCommerz webhook host | [ ] |
| Rate limiting active (auth 20/15min, payment 30/15min, staff read 3000/15min) | [ ] |
| `DISABLE_RATE_LIMIT` unset in production | [ ] |
| JWT secret >= 32 chars and not a known-weak value | [ ] |
| `NODE_ENV=production` fails closed on missing/weak config | [ ] |
| File upload: image type filter + 5 MB limit (avatar); CSV memory storage | [ ] |
| Body size limit 1 MB | [ ] |
| Audit log append-only (no PATCH/PUT/DELETE `/audit-logs/:id` route) | [ ] |
| Passwords hashed with bcrypt, never returned in queries | [ ] |
| No secrets in source code (all via `.env`) | [ ] |

---

## 8. Deployment & migration

| Item | Verified |
|---|---|
| `scripts/migrate-phase1.js` up/down tested on a copy of production data | [ ] |
| `scripts/migrate-phase2.js` up/down tested on a copy of production data | [ ] |
| `npm run create-admin` creates first Super Admin only if none exists | [ ] |
| `npm start` boots and listens on `PORT` | [ ] |
| Database snapshot taken before any migration | [ ] |
| Rollback procedure documented and tested | [ ] |

---

## 9. Sign-off

| Role | Name | Signature | Date |
|---|---|---|---|
| Platform Lead / SUPER_ADMIN | | | |
| Finance Lead / ACCOUNTANT | | | |
| Security Lead | | | |
| Product Owner / BUSINESS_OWNER | | | |

**Go-live decision:** ☐ APPROVED ☐ BLOCKED (items above must be resolved first)
