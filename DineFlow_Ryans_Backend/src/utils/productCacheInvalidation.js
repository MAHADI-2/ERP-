import { redis, isRedisAvailable } from "./redisClient.js";

const PRODUCT_CACHE_PATTERN = "cache:*products*";
const stockChangedSessions = new WeakSet();

export const invalidateProductCaches = async () => {
  if (!redis || (!isRedisAvailable && process.env.NODE_ENV !== "test")) return;

  let cursor = "0";
  const keysToDelete = new Set();
  do {
    const [nextCursor, keys] = await redis.scan(
      cursor,
      "MATCH",
      PRODUCT_CACHE_PATTERN,
      "COUNT",
      100,
    );
    keys.forEach((key) => keysToDelete.add(key));
    cursor = nextCursor;
  } while (cursor !== "0");

  const keys = [...keysToDelete];
  for (let index = 0; index < keys.length; index += 100) {
    await redis.del(...keys.slice(index, index + 100));
  }
};

export const markProductCacheInvalidation = async (session = null) => {
  if (session) {
    stockChangedSessions.add(session);
    return;
  }
  await invalidateProductCaches();
};

export const consumeProductCacheInvalidation = (session) => {
  if (!session || !stockChangedSessions.has(session)) return false;
  stockChangedSessions.delete(session);
  return true;
};
