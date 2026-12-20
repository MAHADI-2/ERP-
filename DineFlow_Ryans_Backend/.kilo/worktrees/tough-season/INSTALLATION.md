# DineFlow — Buyer Installation Guide

One-time software sale. Complete source code and IP ownership transfer.
Installed and operated by the buyer on their own server. NOT a SaaS product.

---

## 1. What you receive

- Complete backend source code (`src/`, `scripts/`, `test/`)
- Complete frontend source code (`fontend/vite/src/`)
- Database models (Mongoose) and safe migration strategy
- Environment templates (`.env.example` for backend, `.env.example` for frontend)
- Installation, deployment, backup/restore, and admin setup guides
- API documentation and user documentation

## 2. Prerequisites

| Component | Requirement |
|-----------|-------------|
| Node.js | 18.x or 20.x LTS |
| MongoDB | 6.0+ with **replica set** (required for transactions) |
| Memory | 2 GB minimum, 4 GB recommended |
| Disk | 20 GB minimum |
| SSL/TLS | Valid certificate for your API domain (production) |

**Why a replica set?** MongoDB transactions (used for GRN, stock movements,
order creation, COD collection) require a replica set or sharded cluster.
Standalone MongoDB will reject transactional operations.

## 3. Backend installation

### 3.1 Copy environment template

```bash
cd DineFlow_Ryans_Backend          # backend folder
cp .env.example .env
```

Edit `.env` and fill in your production values. Never commit `.env`.

Minimum required variables:
- `MONGO_URL` — MongoDB replica set connection string
- `JWT_SECRET` — 32+ random characters
  ```bash
  node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
  ```
  Store the generated value only in `.env` or your secret manager. Rotate it when
  accounts or sessions are compromised. Never place JWT secrets in source code,
  frontend variables, shell history, tickets, or application logs.
- `CLIENT_URL` — your frontend origin (no trailing slash)
- `SERVER_URL` — your backend origin (no trailing slash)
- `CORS_ORIGINS` — comma-separated trusted frontend origins

Optional (enable related features):
- `RESEND_API_KEY`, `MAIL_FROM` — transactional email (OTP, invoices)
- `SSLCZ_STORE_ID`, `SSLCZ_STORE_PASSWD`, `SSLCZ_IS_LIVE` — SSLCommerz payments
- `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` — SMS

### 3.2 Install dependencies

```bash
npm ci --production
```

### 3.3 Create the first admin account

```bash
npm run create-admin
```

This creates the system administrator account using `SEED_ADMIN_EMAIL` and
`SEED_ADMIN_PASSWORD` from `.env`. Change the password immediately after first
login.

### 3.4 Start the server

```bash
npm start
```

The server listens on `PORT` (default 4000). Place it behind a reverse proxy
(nginx, Cloudflare, AWS ALB) handling TLS termination.

For production, use a process manager (PM2 or systemd):

```bash
npm install -g pm2
pm2 start src/index.js --name "dineflow-backend" --env production
pm2 save
pm2 startup
```

## 4. Frontend installation

```bash
cd fontend/vite
cp .env.example .env        # set VITE_API_BASE_URL to your API URL
npm ci --production
npm run build
```

Serve the `dist/` folder via nginx, Cloudflare Pages, Vercel, or S3+CloudFront.
Set `VITE_API_BASE_URL` to your production API URL, e.g.
`https://api.yourdomain.com/api/v1`.

## 5. Database setup

MongoDB must be a replica set. Initialize it (example for localhost):

```bash
mongod --replSet rs0 --dbpath /data/db
mongosh --eval "rs.initiate()"
```

Then point `MONGO_URL` at the replica set:
`mongodb://127.0.0.1:27017/dineflow_production?replicaSet=rs0`

For testing, a separate test database is required (`MONGO_URL_TEST` must differ
from `MONGO_URL`).

## 6. First login

- Backend API health: `GET /` → `{ status: "success", message: ... }`
- Staff/admin login: `/admin` (backend) — use the admin account created above
- Customer storefront: `/` — customers register via `/register`

## 7. Database backup and restore

### Backup
```bash
mongodump --uri="$MONGO_URL" --out=/backups/$(date +%F)
```

### Restore
```bash
mongorestore --uri="$MONGO_URL" /backups/2026-11-20
```

### Before any migration
1. Take a full `mongodump` backup.
2. Test the migration on a staging copy first.
3. Record the migration in the `AuditLog` collection.

## 8. Security checklist (before go-live)

- [ ] `.env` is in `.gitignore` and NOT committed
- [ ] `JWT_SECRET` is 32+ random characters (not a default/weak value)
- [ ] `NODE_ENV=production` (stack traces hidden from clients)
- [ ] `CORS_ORIGINS` lists only trusted frontend domains
- [ ] MongoDB is a replica set (transactions work)
- [ ] TLS/SSL configured on the API domain
- [ ] SSLCommerz uses live credentials and `SSLCZ_IS_LIVE=true`
- [ ] Rate limits active (auth 20/15min, payment 30/15min, API reads bounded)
- [ ] File uploads limited to 1 MB, image types only
- [ ] Admin account created with a strong, unique password
- [ ] No API keys or secrets in frontend code
- [ ] Real `.env` files excluded from the buyer package

## 9. Support

This is a one-time sale with complete source code and IP transfer. The buyer
assumes full responsibility for hosting, operation, and ongoing maintenance.
