import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import { createServer } from "node:http";
import supertest from "supertest";
import app from "../src/app.js";
import { redis, isRedisAvailable } from "../src/utils/redisClient.js";
import { queue } from "../src/QueueService/queueService.js";

import Company from "../src/model/Company.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import User from "../src/model/User.js";
import Country from "../src/model/Country.js";
import AdministrativeLevel from "../src/model/AdministrativeLevel.js";
import AdministrativeUnit from "../src/model/AdministrativeUnit.js";

let mongod, server, request;
const PASSWORD = "StrongPass123!";
let companyA, companyB, division, district, countryA, countryB;
let adminUser, ownerA, opsB;
let tokens = {};

test.after(async () => {
  try { await mongoose.disconnect(); } catch {}
  try { server.close(); } catch {}
  try { await mongod.stop(); } catch {}
  if (isRedisAvailable && redis) await redis.quit();
  if (queue) await queue.close();
});

const baseUser = (overrides) => ({
  name: "Test User",
  email: `geo${Date.now()}${Math.random().toString(36).slice(2)}@example.com`,
  phone: `+88017${String(Math.floor(Math.random() * 900000000 + 100000000))}`,
  password: PASSWORD,
  isVerified: true,
  status: "active",
  isBlocked: false,
  ...overrides,
});
const createUser = async (overrides) => User.create(baseUser(overrides));
const loginAs = async (user) => {
  const res = await request.post("/api/v1/auth/login").send({ email: user.email, password: PASSWORD });
  assert.strictEqual(res.status, 200, `login failed for ${user.email}: ${JSON.stringify(res.body)}`);
  return res.body.data.token;
};

test("GEO-SETUP: connect and seed companies, countries, divisions, users", async () => {
  process.env.RESEND_API_KEY = "";
  process.env.DISABLE_RATE_LIMIT = "true";
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  server = createServer(app);
  await new Promise((r) => server.listen(0, r));
  request = supertest(server);

  companyA = await Company.create({ name: "Geo Co A", code: "GEOA", defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  companyB = await Company.create({ name: "Geo Co B", code: "GEOB", defaultCurrency: "BDT", country: "Bangladesh", isActive: true });
  division = await Division.create({ name: "Dhaka", code: "DHA", isActive: true });
  district = await District.create({ name: "Dhaka", code: "DHA", division: division._id, isActive: true });
  countryA = await Country.create({ code: "TA", name: "Test Country A", currency: "BDT", company: companyA._id, isActive: true });
  countryB = await Country.create({ code: "TB", name: "Test Country B", currency: "USD", company: companyB._id, isActive: true });

  adminUser = await createUser({ role: "admin", company: companyA._id, name: "Geo Admin" });
  ownerA = await createUser({ role: "business-owner", company: companyA._id, name: "Geo Owner A" });
  opsB = await createUser({ role: "warehouse-operator", company: companyB._id, name: "Geo Ops B" });

  tokens.admin = await loginAs(adminUser);
  tokens.ownerA = await loginAs(ownerA);
  tokens.opsB = await loginAs(opsB);
});

test("GEO-AUTH: unauthenticated requests are rejected", async () => {
  const res = await request.get("/api/v1/geography/countries");
  assert.strictEqual(res.status, 401);
});

test("GEO-VIEW: authorized roles can list countries; unauthorized cannot", async () => {
  const adminRes = await request.get("/api/v1/geography/countries").set("Authorization", `Bearer ${tokens.admin}`);
  assert.strictEqual(adminRes.status, 200);
  const ownerRes = await request.get("/api/v1/geography/countries").set("Authorization", `Bearer ${tokens.ownerA}`);
  assert.strictEqual(ownerRes.status, 200);
  const opsRes = await request.get("/api/v1/geography/countries").set("Authorization", `Bearer ${tokens.opsB}`);
  assert.strictEqual(opsRes.status, 403);
});

test("GEO-CREATE: admin can create a country scoped to its company", async () => {
  const res = await request
    .post("/api/v1/geography/countries")
    .set("Authorization", `Bearer ${tokens.admin}`)
    .send({ code: "BD", name: "Bangladesh", currency: "BDT", defaultTimezone: "Asia/Dhaka", isActive: true });
  assert.strictEqual(res.status, 201, JSON.stringify(res.body));
  assert.strictEqual(res.body.data.code, "BD");
  const country = await Country.findById(res.body.data._id);
  assert.ok(country);
  assert.strictEqual(String(country.company), String(companyA._id));
});

test("GEO-CREATE: business-owner cannot create geography (no manage permission)", async () => {
  const res = await request
    .post("/api/v1/geography/countries")
    .set("Authorization", `Bearer ${tokens.ownerA}`)
    .send({ code: "US", name: "United States", currency: "USD" });
  assert.strictEqual(res.status, 403);
});

test("GEO-CREATE: duplicate country code is rejected", async () => {
  const res = await request
    .post("/api/v1/geography/countries")
    .set("Authorization", `Bearer ${tokens.admin}`)
    .send({ code: "BD", name: "Duplicate" });
  assert.strictEqual(res.status, 409);
});

test("GEO-CREATE: admin can create a country for another company (super admin)", async () => {
  const res = await request
    .post("/api/v1/geography/countries")
    .set("Authorization", `Bearer ${tokens.admin}`)
    .send({ code: "US", name: "United States", currency: "USD", company: companyB._id, isActive: true });
  assert.strictEqual(res.status, 201, JSON.stringify(res.body));
  const country = await Country.findById(res.body.data._id);
  assert.strictEqual(String(country.company), String(companyB._id));
});

test("GEO-LIST: non-admin sees only its own company's countries", async () => {
  const ownerRes = await request.get("/api/v1/geography/countries").set("Authorization", `Bearer ${tokens.ownerA}`);
  assert.strictEqual(ownerRes.status, 200);
  const codes = ownerRes.body.data.map((c) => c.code);
  assert.ok(codes.includes("TA"), "ownerA should see companyA's TA");
  assert.ok(codes.includes("BD"), "ownerA should see companyA's BD");
  assert.ok(!codes.includes("TB"), "ownerA should not see companyB's TB");
  assert.ok(!codes.includes("US"), "ownerA should not see companyB's US");
});

test("GEO-GET: company isolation on single country", async () => {
  const ownRes = await request.get(`/api/v1/geography/countries/${countryA._id}`).set("Authorization", `Bearer ${tokens.ownerA}`);
  assert.strictEqual(ownRes.status, 200);
  const crossRes = await request.get(`/api/v1/geography/countries/${countryB._id}`).set("Authorization", `Bearer ${tokens.ownerA}`);
  assert.strictEqual(crossRes.status, 404, "ownerA must not access companyB's country");
  const adminRes = await request.get(`/api/v1/geography/countries/${countryB._id}`).set("Authorization", `Bearer ${tokens.admin}`);
  assert.strictEqual(adminRes.status, 200, "super admin can access any company's country");
});

test("GEO-UPDATE: admin can update its own company's country", async () => {
  const res = await request
    .put(`/api/v1/geography/countries/${countryA._id}`)
    .set("Authorization", `Bearer ${tokens.admin}`)
    .send({ name: "Test Country A Updated" });
  assert.strictEqual(res.status, 200);
  assert.strictEqual(res.body.data.name, "Test Country A Updated");
});

test("GEO-UPDATE: business-owner cannot update geography", async () => {
  const res = await request
    .put(`/api/v1/geography/countries/${countryA._id}`)
    .set("Authorization", `Bearer ${tokens.ownerA}`)
    .send({ name: "Hacked" });
  assert.strictEqual(res.status, 403);
});

test("GEO-UPDATE: cross-company update is rejected for non-admin", async () => {
  const crossRes = await request
    .put(`/api/v1/geography/countries/${countryB._id}`)
    .set("Authorization", `Bearer ${tokens.ownerA}`)
    .send({ name: "Hacked" });
  assert.ok([403, 404].includes(crossRes.status), `non-admin update should be rejected, got ${crossRes.status}`);
});

test("GEO-DELETE: admin can delete its own company's country", async () => {
  const res = await request
    .delete(`/api/v1/geography/countries/${countryA._id}`)
    .set("Authorization", `Bearer ${tokens.admin}`);
  assert.strictEqual(res.status, 200);
  assert.strictEqual(await Country.findById(countryA._id), null);
});

test("GEO-DELETE: business-owner cannot delete geography", async () => {
  const res = await request
    .delete(`/api/v1/geography/countries/${countryB._id}`)
    .set("Authorization", `Bearer ${tokens.ownerA}`);
  assert.strictEqual(res.status, 403);
});

test("GEO-LEVELS: admin can create and list levels scoped to company", async () => {
  const c = await Country.create({ code: "GB", name: "United Kingdom", currency: "GBP", company: companyA._id, isActive: true });
  const createRes = await request
    .post("/api/v1/geography/levels")
    .set("Authorization", `Bearer ${tokens.admin}`)
    .send({ country: c._id, name: "Region", code: "REG", level: 1, isRequired: true });
  assert.strictEqual(createRes.status, 201, JSON.stringify(createRes.body));
  assert.strictEqual(String(createRes.body.data.company), String(companyA._id));

  const listRes = await request.get("/api/v1/geography/levels").set("Authorization", `Bearer ${tokens.admin}`);
  assert.strictEqual(listRes.status, 200);
});

test("GEO-LEVELS: business-owner cannot create levels", async () => {
  const c = await Country.create({ code: "DE", name: "Germany", currency: "EUR", company: companyA._id, isActive: true });
  const res = await request
    .post("/api/v1/geography/levels")
    .set("Authorization", `Bearer ${tokens.ownerA}`)
    .send({ country: c._id, name: "State", code: "STATE", level: 1 });
  assert.strictEqual(res.status, 403);
});

test("GEO-UNITS: admin can create a unit; invalid parent rejected", async () => {
  const c = await Country.create({ code: "FR", name: "France", currency: "EUR", company: companyA._id, isActive: true });
  const level = await AdministrativeLevel.create({ country: c._id, company: companyA._id, name: "Region", code: "REG", level: 1 });
  const createRes = await request
    .post("/api/v1/geography/units")
    .set("Authorization", `Bearer ${tokens.admin}`)
    .send({ country: c._id, level: level._id, name: "Paris Region", code: "PAR", isActive: true });
  assert.strictEqual(createRes.status, 201, JSON.stringify(createRes.body));

  const level2 = await AdministrativeLevel.create({ country: c._id, company: companyA._id, name: "District", code: "DIST", level: 2 });
  const badParent = await AdministrativeUnit.create({ country: c._id, company: companyA._id, level: level2._id, name: "X", code: "X" });
  const badRes = await request
    .post("/api/v1/geography/units")
    .set("Authorization", `Bearer ${tokens.admin}`)
    .send({ country: c._id, level: level._id, name: "Bad", code: "BAD", parentUnit: badParent._id });
  assert.strictEqual(badRes.status, 400);
});

test("GEO-UNITS: list units is company-scoped", async () => {
  const res = await request.get("/api/v1/geography/units").set("Authorization", `Bearer ${tokens.ownerA}`);
  assert.strictEqual(res.status, 200);
  for (const unit of res.body.data) {
    assert.strictEqual(String(unit.company), String(companyA._id));
  }
});

test("GEO-TREE: admin can get tree; cross-company rejected", async () => {
  const c = await Country.create({ code: "AU", name: "Australia", currency: "AUD", company: companyA._id, isActive: true });
  const treeRes = await request.get(`/api/v1/geography/tree/${c._id}`).set("Authorization", `Bearer ${tokens.admin}`);
  assert.strictEqual(treeRes.status, 200);

  const cB = await Country.create({ code: "NZ", name: "New Zealand", currency: "NZD", company: companyB._id, isActive: true });
  const crossRes = await request.get(`/api/v1/geography/tree/${cB._id}`).set("Authorization", `Bearer ${tokens.ownerA}`);
  assert.strictEqual(crossRes.status, 404);
});

test("GEO-ADDRESS-FORMAT: admin can get address format; cross-company rejected", async () => {
  const c = await Country.create({ code: "CA", name: "Canada", currency: "CAD", company: companyA._id, isActive: true });
  const res = await request.get(`/api/v1/geography/address-format/${c._id}`).set("Authorization", `Bearer ${tokens.admin}`);
  assert.strictEqual(res.status, 200);
  assert.ok(res.body.data.country);

  const cB = await Country.create({ code: "MX", name: "Mexico", currency: "MXN", company: companyB._id, isActive: true });
  const crossRes = await request.get(`/api/v1/geography/address-format/${cB._id}`).set("Authorization", `Bearer ${tokens.ownerA}`);
  assert.strictEqual(crossRes.status, 404);
});
