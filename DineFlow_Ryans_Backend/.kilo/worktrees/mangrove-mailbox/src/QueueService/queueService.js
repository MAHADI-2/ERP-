import { Queue, Worker, Job } from "bullmq";
import { redis, isRedisAvailable } from "../utils/redisClient.js";

const queueName = "order-processing";
let queue;

const connectionOptions = {
  host: process.env.REDIS_HOST || "localhost",
  port: Number(process.env.REDIS_PORT) || 6379,
  password: process.env.REDIS_PASSWORD || undefined,
  tls: process.env.REDIS_TLS === "false" ? undefined : {},
  maxRetriesPerRequest: null,
  enableReadyCheck: false,
};

if (isRedisAvailable && redis) {
  queue = new Queue(queueName, { connection: connectionOptions });
}

export { queue, queueName, connectionOptions };

export const addOrderJob = async (orderData) => {
  if (!queue || !isRedisAvailable) {
    return null;
  }

  return queue.add("process-order", orderData, {
    attempts: 3,
    backoff: { type: "exponential", delay: 2000 },
    removeOnComplete: 100,
    removeOnFail: 50,
  });
};

export const processOrderJob = async (handler) => {
  if (!queue || !isRedisAvailable) {
    return null;
  }

  return new Worker(queueName, handler, {
    connection: connectionOptions,
    concurrency: 10,
  });
};

export default { queue, queueName, connectionOptions, addOrderJob, processOrderJob };
