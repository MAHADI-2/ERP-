# DineFlow — Buyer Handover & Ownership Transfer Checklist

One-time software sale. Complete source code and intellectual property (IP)
ownership transfer to the buyer. Installed and operated by the buyer on their
own server. NOT a SaaS product. No recurring billing, no platform tenant
billing, no SaaS customer management.

---

## 1. Deliverables included in the transfer

| Item | Location | Notes |
|------|----------|-------|
| Complete backend source code | `src/` | Express + Mongoose (ES modules) |
| Complete frontend source code | `fontend/vite/src/` | React 19 + Vite + Tailwind CSS v4 |
| API route definitions | `src/api.js` | All `/api/v1` routes |
| Database models | `src/model/` | 74 Mongoose models |
| Controllers & services | `src/*Service&controller/` | Business logic |
| Authentication & authorization | `src/midleware/` | JWT, RBAC, scopes |
| Migration scripts | `src/utils/migrations/`, `scripts/` | Safe, non-destructive |
| Seed scripts | `scripts/seed-demo.js`, `scripts/create-admin.js` | Demo data + admin setup |
| Tests | `test/` | 263 backend tests |
| Environment templates | `.env.example`, `fontend/vite/.env.example` | No real credentials |
| Installation guide | `INSTALLATION.md` | Step-by-step buyer install |
| Deployment guide | `DEPLOYMENT.md` | Production deployment |
| Final completion report | `DINEFLOW_FINAL_COMPLETION_REPORT.md` | Test results & change log |

## 2. Items REMOVED (not included)

- Real `.env` files (replaced by `.env.example` templates)
- API secrets, passwords, private tokens, database credentials
- `node_modules/` (regenerate with `npm ci`)
- Local development artifacts and debug files
- Sensitive logs
- Any real buyer/production data

## 3. Third-party dependency inventory

Backend (`package.json`): bcryptjs, bullmq, cors, dotenv, express,
express-rate-limit, helmet, ioredis, jsonwebtoken, mongoose, morgan, multer,
nodemailer, pdf-lib, pdfkit, resend, sslcommerz-lts, validator.
Dev: mongodb-memory-server, nodemon, supertest.

Frontend (`fontend/vite/package.json`): react, react-dom, react-router-dom,
axios, lucide-react, three, @tailwindcss/vite.
Dev: vite, @vitejs/plugin-react, oxlint, @types/react.

Each library is distributed under its own open-source license. DineFlow does
NOT claim exclusive ownership of third-party libraries or assets. The buyer
must review and comply with each dependency's license before commercial
redistribution. Licenses include MIT, ISC, Apache-2.0, and others — check
`package-lock.json` / `node_modules/*/package.json` for each package's license.

## 4. Asset license inventory

- Images, fonts, and icons used in the frontend are subject to their own
  licenses. Lucide icons are MIT. Any other assets must be verified by the
  buyer before commercial use.

## 5. Ownership transfer steps

1. Receive the full source code repository (this project).
2. Copy `.env.example` to `.env` (backend) and `.env.example` to `.env`
   (frontend); fill in your own values.
3. Provision a MongoDB 6.0+ replica set.
4. Install backend dependencies: `npm ci --production`.
5. Install frontend dependencies: `cd fontend/vite && npm ci --production`.
6. Build the frontend: `npm run build`.
7. Create the admin account: `npm run create-admin`.
8. Start the backend: `npm start` (behind a reverse proxy with TLS).
9. Serve the frontend `dist/` folder.
10. Log in as admin and configure: company, branches, warehouses, employees,
    roles, geography, currencies, tax settings.
11. Change all default passwords immediately.
12. Take a baseline `mongodump` backup.

## 6. What the buyer owns

- 100% of the DineFlow application source code
- 100% of intellectual property in the DineFlow codebase
- Full right to modify, host, sell, or sublicense the software
- No recurring fees to the seller
- No SaaS platform dependency

## 7. What the buyer does NOT own

- Third-party open-source libraries (remain under their original licenses)
- Third-party assets (images, fonts, icons) unless separately licensed

## 8. Support and warranty

This is a one-time sale. The seller provides the source code as-is. The buyer
assumes full responsibility for installation, hosting, security, operation,
backups, and ongoing maintenance. No ongoing support or updates are included
unless separately agreed in writing.
