import { redis, isRedisAvailable } from "./redisClient.js";

export const invalidateCategoryCaches = async () => {
  if (!redis || (!isRedisAvailable && process.env.NODE_ENV !== "test")) return;

  try {
    let cursor = "0";
    const keysToDelete = new Set();
    do {
      const [nextCursor, keys] = await redis.scan(cursor, "MATCH", "cache:*categories*", "COUNT", 100);
      keys.forEach((key) => keysToDelete.add(key));
      cursor = nextCursor;
    } while (cursor !== "0");

    const keys = [...keysToDelete];
    for (let index = 0; index < keys.length; index += 100) {
      await redis.del(...keys.slice(index, index + 100));
    }
  } catch (error) {
    console.warn("[Cache] Category cache invalidation failed:", error.message);
  }
};
