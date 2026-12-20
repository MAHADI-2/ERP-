# PRODUCTION DEPLOYMENT GUIDE — Enterprise E-commerce System

This document covers production deployment, security hardening, and operational
checklists for the Ryans-style MERN e-commerce backend.

## 1. Prerequisites

| Component | Requirement |
|-----------|-------------|
| Node.js | 18.x or 20.x LTS |
| MongoDB | 6.0+ with **replica set** (required for transactions) |
| Memory | 2 GB minimum, 4 GB recommended |
| Disk | 20 GB minimum |
| SSL/TLS | Valid certificate for API domain |

**Why replica set?** MongoDB transactions (used for GRN, stock movements, order
creation, COD collection) require a replica set or sharded cluster. Standalone
MongoDB will reject transactional operations with a 503 error.

## 2. Environment Variables

1. Copy `.env.production` to `.env`:
   ```bash
   cp .env.production .env
   ```
2. Fill in every value marked `REQUIRED`.
3. Generate a strong JWT secret (32+ random characters):
   ```bash
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```
4. **Never commit `.env` to Git.** Add it to `.gitignore`.

### Minimum required production variables

| Variable | Purpose |
|----------|---------|
| `MONGO_URL` | MongoDB connection string (replica set) |
| `JWT_SECRET` | Signing key for JWT tokens |
| `CLIENT_URL` | Frontend origin (CORS) |
| `SERVER_URL` | Backend origin |
| `SSLCZ_STORE_ID` / `SSLCZ_STORE_PASSWD` | SSLCommerz credentials |
| `SSLCZ_IS_LIVE` | Set to `true` in production |
| `SSLCZ_SANDBOX` | Set to `false` in production |

Optional but recommended:
| Variable | Purpose |
|----------|---------|
| `RESEND_API_KEY` / `MAIL_FROM` | Transactional email (OTP, invoices) |
| `TWILIO_*` or `SMS_GATEWAY_URL` / `SMS_API_KEY` | SMS notifications |
| `CORS_ORIGINS` | Additional allowed frontend origins |

## 3. Backend Deployment

### 3.1 Install dependencies
```bash
cd backend
npm ci --production
```

### 3.2 Seed the database (first deploy only)
```bash
npm run seed -- --force
```
⚠️ `--force` drops all existing collections. Use only on an empty production
database or when you intend to reset data.

### 3.3 Start the server
```bash
npm start
```
The server listens on `PORT` (default 4000). Place it behind a reverse proxy
(nginx, Cloudflare, AWS ALB) handling TLS termination.

### 3.4 Process manager (recommended)
Use PM2 or systemd to keep the process alive:

**PM2 example:**
```bash
npm install -g pm2
pm2 start src/index.js --name "ryans-backend" --env production
pm2 save
pm2 startup
```

## 4. Frontend Deployment

Build the Vite frontend:
```bash
cd fontend/vite
npm ci --production
npm run build
```

Serve `dist/` via nginx, Cloudflare Pages, Vercel, or S3+CloudFront.
Set `VITE_API_BASE_URL` to your production API URL (e.g.
`https://api.yourdomain.com/api/v1`).

## 5. Security Checklist

Before going live, verify every item:

- [ ] `.env` is in `.gitignore` and not committed
- [ ] `JWT_SECRET` is 32+ random characters (not the default `1232`)
- [ ] `SSLCZ_STORE_PASSWD` is the live production key, not sandbox
- [ ] `SSLCZ_IS_LIVE=true` and `SSLCZ_SANDBOX=false`
- [ ] MongoDB is a replica set (transactions work)
- [ ] TLS/SSL is configured on the API domain
- [ ] `CORS_ORIGINS` lists only trusted frontend domains
- [ ] Rate limits are active (auth: 20/15min, payment: 30/15min, API: 100/15min)
- [ ] Helmet CSP headers do not block required resources
- [ ] File uploads are limited to 1 MB and image types only
- [ ] Admin account created with a strong password
- [ ] No API keys or secrets in frontend code
- [ ] Error responses do not leak stack traces in production (`NODE_ENV=production`)

## 6. API Endpoints Summary

All routes are prefixed with `/api/v1`.

| Group | Endpoints | Auth |
|-------|-----------|------|
| Auth | `/auth/register`, `/auth/login`, `/auth/me`, `/auth/forgot-password`, etc. | Public / JWT |
| Products | `/products`, `/products/:id`, approval workflow | JWT + roles |
| Orders | `/orders`, `/orders/my`, `/orders/:id` | JWT |
| Payments | `/payment/init`, `/payment/success/:tranId`, IPN | JWT / Public webhook |
| Returns | `/returns`, `/returns/my`, `/returns/:id/*` | JWT + roles |
| Inventory | `/inventory/*` | JWT + employee + regional |
| Procurement | `/suppliers`, `/purchase-requests`, `/purchase-orders`, `/grns` | JWT + roles |
| Courier | `/couriers`, `/shipments`, `/track/:trackingNumber` | JWT + roles / Public track |
| Finance | `/finance/comprehensive`, `/finance/sales`, `/finance/outstanding-balances` | JWT + admin/manager |
| Dashboard | `/admin/dashboard`, `/admin/dashboard/comprehensive` | Admin only |
| Regional | `/regions/divisions`, `/regions/districts`, `/regions/upazila`, `/regions/warehouses` | JWT + employee |
| Employees | `/employees/*` | Admin only |
| Customers | `/customers/*` | Admin + manager |
| Marketing | `/campaigns/*` | JWT + roles |
| Directives | `/directives/*` | JWT + employee |
| Notifications | `/notifications/*` | JWT |
| SMS | `/sms/config`, `/sms/send` | JWT + roles |
| Expenses | `/expenses/*` | JWT + roles |
| Audit | `/audit-logs` | Admin only |

## 7. Testing

Run the existing schema/unit tests:
```bash
npm test
```

Run the E2E workflow tests (requires live MongoDB):
```bash
npm test -- test/e2e-workflow.test.js
```

⚠️ E2E tests create real orders, inventory movements, and financial records.
Run against a **staging** database, not production.

## 8. Data Integrity & Backup

### MongoDB backup
```bash
mongodump --uri="$MONGO_URL" --out=/backups/$(date +%F)
```

### Restore
```bash
mongorestore --uri="$MONGO_URL" /backups/2026-11-14
```

### Before any migration
1. Take a full `mongodump` backup.
2. Test the migration on a staging copy first.
3. Record the migration in `AuditLog` collection.

## 9. Monitoring & Logging

- Request logs: `morgan` format (stdout)
- Errors: printed to stderr with stack traces (hidden from client in production)
- Audit logs: `AuditLog` MongoDB collection (immutable, append-only)
- SMS log: `SmsLog` collection
- Financial ledger: `FinancialTransaction` collection

Set up log rotation and alerting on 5xx errors.

## 10. Credentials & External Services to Configure

| Service | Purpose | Credentials needed |
|---------|---------|-------------------|
| MongoDB Atlas | Primary database | Connection string + user |
| SSLCommerz | Online payment gateway | Store ID, Store Password |
| Resend | Transactional email | API Key, From address |
| Twilio / SMS Gateway | SMS notifications | Account SID, Auth Token, Phone |
| SSL Certificate | TLS termination | Cert + key for API domain |
| Frontend hosting | Storefront + admin dashboard | Hosting provider account |

## 11. Rollback Plan

1. Revert application code to previous Git tag.
2. Restore MongoDB from pre-deploy backup (`mongorestore`).
3. Verify health endpoint: `GET /`
4. Verify auth: login as admin and customer.
5. Verify a sample order flow end-to-end.

## 12. Support

Report issues at: https://github.com/Kilo-Org/kilocode/issues
