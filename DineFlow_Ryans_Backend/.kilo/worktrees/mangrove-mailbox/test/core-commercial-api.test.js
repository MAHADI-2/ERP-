import test from "node:test";
import assert from "node:assert/strict";
import { MongoMemoryServer } from "mongodb-memory-server";
import mongoose from "mongoose";
import supertest from "supertest";
import app from "../src/app.js";
import { redis, isRedisAvailable } from "../src/utils/redisClient.js";
import { queue } from "../src/QueueService/queueService.js";

let mongod;

test.before(async () => {
  await mongoose.disconnect();
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});

test.after(async () => {
  if (isRedisAvailable && redis) await redis.quit();
  if (queue) await queue.close();
  await mongoose.disconnect();
  await mongod?.stop();
});

test("commercial, serialized and POS APIs require authentication", async () => {
  const request = supertest(app);
  const responses = await Promise.all([
    request.post("/api/v1/commercial-documents").send({}),
    request.post("/api/v1/serialized-items").send({}),
    request.post("/api/v1/pos/sessions/open").send({}),
  ]);
  for (const response of responses) assert.equal(response.status, 401);
});
