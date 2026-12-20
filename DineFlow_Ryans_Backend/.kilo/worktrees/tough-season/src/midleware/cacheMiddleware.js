import { redis, isRedisAvailable } from "../utils/redisClient.js";

const CACHE_TTL_SECONDS = 300;

export const cacheMiddleware = (req, res, next) => {
  if (!isRedisAvailable || !redis) {
    return next();
  }

  if (req.method !== "GET") {
    return next();
  }

  const cacheKey = `cache:${req.originalUrl}${req.user ? `:u:${req.user._id}` : ""}`;

  redis.get(cacheKey, (err, cached) => {
    if (err) {
      console.warn("[Cache] Read error:", err.message);
      return next();
    }

    if (cached) {
      try {
        const parsed = JSON.parse(cached);
        res.set("X-Cache", "HIT");
        return res.json(parsed);
      } catch (parseErr) {
        console.warn("[Cache] Parse error:", parseErr.message);
        return next();
      }
    }

    const originalJson = res.json.bind(res);
    res.json = (data) => {
      try {
        res.set("X-Cache", "MISS");
        redis.setex(cacheKey, CACHE_TTL_SECONDS, JSON.stringify(data), (setErr) => {
          if (setErr) {
            console.warn("[Cache] Write error:", setErr.message);
          }
        });
      } catch (e) {
        console.warn("[Cache] Serialization error:", e.message);
      }
      return originalJson(data);
    };

    return next();
  });
};

export default cacheMiddleware;
