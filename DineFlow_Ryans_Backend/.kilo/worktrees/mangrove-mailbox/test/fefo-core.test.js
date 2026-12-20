import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import Inventory from "../src/model/Inventory.js";
import { allocateFefo } from "../src/InventoryService&controller/batchTrackingService.js";

let mongod;

test.before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});

test.after(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

test("FEFO allocates earliest unexpired batch quantities", async () => {
  const product = new mongoose.Types.ObjectId();
  const warehouse = new mongoose.Types.ObjectId();
  await Inventory.create({
    product,
    warehouse,
    physicalStock: 8,
    batches: [
      { batchNumber: "LATER", quantityReceived: 5, quantityAvailable: 5, expiryDate: new Date(Date.now() + 120 * 86400000) },
      { batchNumber: "EARLY", quantityReceived: 3, quantityAvailable: 3, expiryDate: new Date(Date.now() + 30 * 86400000) },
      { batchNumber: "EXPIRED", quantityReceived: 2, quantityAvailable: 2, expiryDate: new Date(Date.now() - 86400000) },
    ],
  });
  const allocation = await allocateFefo({ product, warehouse, quantity: 4 });
  assert.deepEqual(allocation, [
    { batchNumber: "EARLY", quantity: 3 },
    { batchNumber: "LATER", quantity: 1 },
  ]);
});

test("FEFO rejects allocation that would exceed unexpired batch quantity", async () => {
  const product = new mongoose.Types.ObjectId();
  const warehouse = new mongoose.Types.ObjectId();
  await Inventory.create({
    product,
    warehouse,
    physicalStock: 1,
    batches: [{ batchNumber: "ONLY", quantityReceived: 1, quantityAvailable: 1, expiryDate: new Date(Date.now() + 30 * 86400000) }],
  });
  await assert.rejects(
    () => allocateFefo({ product, warehouse, quantity: 2 }),
    /insufficient/,
  );
});
