# Scaling Guide: Caching & Queueing

This project uses **Upstash Redis** (TLS-enabled) for caching and BullMQ for background job processing.
A graceful local fallback is built in: when Redis is unavailable or credentials are missing, the app runs in **local-only mode**.

---

## Architecture

### 1. Redis Client (`src/utils/redisClient.js`)

- Connects to Redis using `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`.
- Uses TLS (`tls: {}`) — required for Upstash.
- `maxRetriesPerRequest: null` — required by BullMQ.
- `enableReadyCheck: false` — avoids readiness check failures.
- **Graceful fallback**: If Redis connection fails or env vars are missing, `isRedisAvailable` is set to `false` and the app continues without crashing.

### 2. Cache Middleware (`src/midleware/cacheMiddleware.js`)

- Caches successful `GET` responses keyed by `req.originalUrl`.
- TTL: 300 seconds (5 minutes).
- Sets `X-Cache: HIT` / `X-Cache: MISS` response headers.
- When Redis is unavailable, bypasses cache entirely (`return next()`).
- Applied to public storefront GET routes (products, categories, brands, etc.).

### 3. BullMQ Queue (`src/QueueService/queueService.js`)

- Queue name: `order-processing`.
- Used for background order processing (stock deduction, emails, etc.).
- When Redis is unavailable, falls back to **synchronous processing** in the controller.

---

## Local Development

No Redis credentials needed. The app detects missing `REDIS_HOST`/`REDIS_PORT` and runs in local-only mode:

```bash
# .env (no REDIS_* values)
PORT=4000
MONGO_URL=...
```

- Cache middleware → bypasses (cache disabled)
- BullMQ queue → `null`, orders processed synchronously

Run tests:

```bash
npm test
```

---

## Production (Upstash Redis)

Set Redis credentials in `.env`:

```bash
REDIS_HOST=your-instance.upstash.io
REDIS_PORT=6379
REDIS_PASSWORD=your_upstash_password
```

- Cache middleware → caches GET responses for 5 minutes
- BullMQ queue → orders processed in background workers

Start a worker for background jobs:

```bash
# Example worker entry point
node -e "
import { processOrderJob } from './src/QueueService/queueService.js';
const worker = processOrderJob(async (job) => {
  // handle stock deduction, emails, etc.
  console.log('Processing order:', job.data);
});
"
```

---

## Switching Modes

| Mode | REDIS_HOST set? | Cache | Order Queue |
|------|----------------|-------|-------------|
| Local / Dev | No | Disabled | Synchronous |
| Production / Upstash | Yes | Enabled (5 min TTL) | Background (BullMQ) |

To **enable** Redis: add `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD` to `.env` and restart.
To **disable** Redis: remove/comment out `REDIS_HOST`/`REDIS_PORT` from `.env` and restart.
