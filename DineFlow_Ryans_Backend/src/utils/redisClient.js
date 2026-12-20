import Redis from "ioredis";

let redis;
let isRedisAvailable = false;

const isTest = process.env.NODE_ENV === "test";

if (isTest) {
  // In-memory mock Redis client for tests. It never connects to Upstash, so
  // tests run without real credentials and do not keep the event loop alive.
  const store = new Map();
  redis = {
    connect: async () => {},
    quit: async () => {},
    disconnect: () => {},
    unref: () => {},
    ref: () => {},
    on: () => {},
    once: () => {},
    off: () => {},
    get: (key, cb) => {
      const value = store.get(key);
      if (cb) cb(null, value === undefined ? null : value);
      return value === undefined ? null : value;
    },
    setex: (key, _ttl, value, cb) => {
      store.set(key, value);
      if (cb) cb(null, "OK");
      return "OK";
    },
    set: (key, value, cb) => {
      store.set(key, value);
      if (cb) cb(null, "OK");
      return "OK";
    },
    del: (...keys) => {
      const cb = typeof keys[keys.length - 1] === "function" ? keys.pop() : null;
      let removed = 0;
      for (const key of keys) {
        if (store.has(key)) {
          store.delete(key);
          removed += 1;
        }
      }
      if (cb) cb(null, removed);
      return removed;
    },
    scan: async (cursor, ...args) => {
      const matchIndex = args.indexOf("MATCH");
      const pattern = matchIndex >= 0 ? args[matchIndex + 1] : "*";
      const regex = new RegExp(`^${pattern.replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`);
      const keys = [...store.keys()].filter((key) => regex.test(key));
      const start = Number(cursor) || 0;
      const page = keys.slice(start, start + 100);
      const next = start + page.length >= keys.length ? "0" : String(start + page.length);
      return [next, page];
    },
  };
  isRedisAvailable = false;
  console.warn("[Redis] Test mode: using in-memory mock Redis client (no Upstash connection)");
} else if (process.env.REDIS_HOST && process.env.REDIS_PORT) {
  redis = new Redis({
    host: process.env.REDIS_HOST,
    port: Number(process.env.REDIS_PORT),
    password: process.env.REDIS_PASSWORD || undefined,
    tls: process.env.REDIS_TLS === "false" ? undefined : {
      rejectUnauthorized: false
    },
    maxRetriesPerRequest: null,
    enableReadyCheck: false,
    lazyConnect: true,
    connectTimeout: 5000,
    retryStrategy: () => null,
    maxConnectionRetries: 0,
  });

  redis.connect().catch((err) => {
    console.warn("[Redis] Connection failed, falling back to local-only mode:", err.message);
    isRedisAvailable = false;
  });

  redis.on("connect", () => {
    console.log("[Redis] Connected successfully");
    isRedisAvailable = true;
    try { redis.unref(); } catch { /* ignore */ }
  });

  redis.on("error", (err) => {
    console.warn("[Redis] Error:", err.message);
    isRedisAvailable = false;
  });

  redis.on("close", () => {
    isRedisAvailable = false;
  });
} else {
  console.warn("[Redis] REDIS_HOST/REDIS_PORT not set, running in local-only mode (cache disabled)");
}

export { redis, isRedisAvailable };

export default { redis, isRedisAvailable };
