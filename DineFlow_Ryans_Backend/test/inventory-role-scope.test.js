import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import EmployeeAssignment from "../src/model/EmployeeAssignment.js";
import Inventory from "../src/model/Inventory.js";
import User from "../src/model/User.js";
import Warehouse from "../src/model/Warehouse.js";
import { listInventory } from "../src/InventoryService&controller/inventoryService.js";

let mongod;

test.beforeEach(async () => {
  await mongoose.disconnect();
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});

test.afterEach(async () => {
  await mongoose.disconnect();
  if (mongod) await mongod.stop();
  mongod = undefined;
});

test("inventory rows follow warehouse, branch, and owner scopes", async () => {
  const company = await Company.create({ name: "Inventory Scope Co" });
  const division = new mongoose.Types.ObjectId();
  const district = new mongoose.Types.ObjectId();
  const branchA = await Branch.create({
    company: company._id,
    name: "Branch A",
    code: "INV-A",
    address: { city: "Dhaka", division, district },
  });
  const branchB = await Branch.create({
    company: company._id,
    name: "Branch B",
    code: "INV-B",
    address: { city: "Chattogram", division, district },
  });
  const warehouseA = await Warehouse.create({
    company: company._id,
    branch: branchA._id,
    name: "Warehouse A",
    code: "INV-WHA",
    division,
    district,
    address: "Dhaka",
  });
  const warehouseB = await Warehouse.create({
    company: company._id,
    branch: branchB._id,
    name: "Warehouse B",
    code: "INV-WHB",
    division,
    district,
    address: "Chattogram",
  });
  const createUser = (role, overrides = {}) => User.create({
    name: role,
    email: `${role}@inventory-scope.test`,
    password: "StrongPass123!",
    role,
    company: company._id,
    ...overrides,
  });
  const admin = await createUser("admin");
  const warehouseManager = await createUser("warehouse-manager");
  const branchManager = await createUser("branch-manager", { branch: branchA._id });
  const owner = await createUser("business-owner");

  await EmployeeAssignment.create({
    employee: warehouseManager._id,
    role: "warehouse-manager",
    warehouse: warehouseA._id,
    branch: branchA._id,
    createdBy: admin._id,
  });
  await EmployeeAssignment.create({
    employee: branchManager._id,
    role: "branch-manager",
    branch: branchA._id,
    createdBy: admin._id,
  });

  const productIds = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
  await Inventory.create([
    { product: productIds[0], warehouse: warehouseA._id, physicalStock: 200 },
    { product: productIds[1], warehouse: warehouseA._id, physicalStock: 182 },
    { product: productIds[2], warehouse: warehouseB._id, physicalStock: 50 },
  ]);

  const [warehouseResult, branchResult, ownerResult] = await Promise.all([
    listInventory({}, warehouseManager),
    listInventory({}, branchManager),
    listInventory({}, owner),
  ]);
  const warehouseIds = (result) => result.items.map((item) => String(item.warehouse?._id || item.warehouse));
  const physicalUnits = (result) => result.items.reduce((sum, item) => sum + item.physicalStock, 0);

  assert.deepEqual(warehouseIds(warehouseResult), [String(warehouseA._id), String(warehouseA._id)]);
  assert.equal(physicalUnits(warehouseResult), 382);
  assert.deepEqual(branchResult.items.map((item) => String(item.warehouse?._id || item.warehouse)), [
    String(warehouseA._id),
    String(warehouseA._id),
  ]);
  assert.equal(physicalUnits(branchResult), 382);
  assert.equal(ownerResult.items.length, 3);
  assert.equal(physicalUnits(ownerResult), 432);
});

test("branch manager inventory loads from user.branch when no EmployeeAssignment exists yet (reload race)", async () => {
  const company = await Company.create({ name: "Inventory Race Co" });
  const division = new mongoose.Types.ObjectId();
  const district = new mongoose.Types.ObjectId();
  const branchA = await Branch.create({
    company: company._id,
    name: "Branch A",
    code: "INV-RACE",
    address: { city: "Dhaka", division, district },
  });
  const warehouseA = await Warehouse.create({
    company: company._id,
    branch: branchA._id,
    name: "Warehouse A",
    code: "INV-RACE-WHA",
    division,
    district,
    address: "Dhaka",
  });
  const createUser = (role, overrides = {}) => User.create({
    name: role,
    email: `${role}@inventory-race.test`,
    password: "StrongPass123!",
    role,
    company: company._id,
    ...overrides,
  });
  // Branch manager with branch set but NO EmployeeAssignment record (simulates
  // immediate reload after login before assignment records are created).
  const branchManager = await createUser("branch-manager", { branch: branchA._id });

  const productIds = [new mongoose.Types.ObjectId(), new mongoose.Types.ObjectId()];
  await Inventory.create([
    { product: productIds[0], warehouse: warehouseA._id, physicalStock: 100 },
    { product: productIds[1], warehouse: warehouseA._id, physicalStock: 50 },
  ]);

  const result = await listInventory({}, branchManager);
  const warehouseIds = result.items.map((item) => String(item.warehouse?._id || item.warehouse));
  assert.ok(warehouseIds.every((id) => id === String(warehouseA._id)), `Expected only warehouse A, got ${warehouseIds}`);
  const physicalUnits = result.items.reduce((sum, item) => sum + item.physicalStock, 0);
  assert.equal(physicalUnits, 150);
});
