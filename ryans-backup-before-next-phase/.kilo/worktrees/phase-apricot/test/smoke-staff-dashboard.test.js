import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createServer } from "node:http";
import supertest from "supertest";
import app from "../src/app.js";
import { redis, isRedisAvailable } from "../src/utils/redisClient.js";
import { queue } from "../src/QueueService/queueService.js";

test.after(async () => {
  if (isRedisAvailable && redis) await redis.quit();
  if (queue) await queue.close();
});

import User from "../src/model/User.js";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import Warehouse from "../src/model/Warehouse.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";

let mongod, server, request;
const PASSWORD = "StrongPass123!";
let token;

test("setup", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  server = createServer(app);
  await new Promise((r) => server.listen(0, r));
  request = supertest(server);
  const company = await Company.create({ name: "Smoke Co", code: "SC", defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  const division = await Division.create({ name: "Dhaka", code: "DHA", isActive: true });
  const district = await District.create({ name: "Dhaka", code: "DHA", division: division._id, isActive: true });
  const branch = await Branch.create({ company: company._id, name: "Branch", code: "BR", city: "Dhaka", division: division._id, district: district._id, address: { city: "Dhaka", district: district._id, division: division._id }, isActive: true });
  await Warehouse.create({ company: company._id, branch: branch._id, name: "WH", code: "WH", division: division._id, district: district._id, address: "Dhaka", isActive: true });
  const admin = await User.create({ name: "Admin", email: `admin${Date.now()}@example.com`, phone: "+8801700000000", password: PASSWORD, role: "admin", company: company._id, branch: branch._id, isVerified: true, status: "active", isBlocked: false });
  const res = await request.post("/api/v1/auth/login").send({ email: admin.email, password: PASSWORD });
  token = res.body.data.token;
});

test("staff dashboard endpoints return 200 for admin", async () => {
  for (const path of ["/api/v1/staff/dashboard", "/api/v1/staff/reports", "/api/v1/staff/period-close", "/api/v1/staff/payments", "/api/v1/staff/visits", "/api/v1/staff/targets"]) {
    const res = await request.get(path).set("Authorization", `Bearer ${token}`);
    assert.ok(res.status === 200, `${path} returned ${res.status}: ${JSON.stringify(res.body)}`);
  }
});

test("staff dashboard requires auth", async () => {
  const res = await request.get("/api/v1/staff/dashboard");
  assert.strictEqual(res.status, 401);
});

test("teardown", async () => {
  if (server) server.close();
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
});
