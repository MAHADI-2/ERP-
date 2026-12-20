import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import Warehouse from "../src/model/Warehouse.js";
import { createWarehouse, updateWarehouse } from "../src/RegionalService&controller/regionalService.js";

let mongod;

test.before(async () => {
  mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
});

test.after(async () => {
  await mongoose.disconnect();
  await mongod.stop();
});

test("warehouse create and update accept empty optional reference fields", async () => {
  const division = new mongoose.Types.ObjectId();
  const district = new mongoose.Types.ObjectId();
  const branch = new mongoose.Types.ObjectId();

  const created = await createWarehouse({
    name: "Optional Branch Warehouse",
    code: "OBW",
    company: "",
    branch: "",
    division,
    district,
    upazila: "",
    manager: "",
    countryId: "",
    address: "Dhaka",
  }, null, null);

  assert.equal(created.company, null);
  assert.equal(created.branch, null);
  assert.equal(created.upazila, null);
  assert.equal(created.manager, null);
  assert.equal(created.countryId, null);

  const warehouse = await Warehouse.findByIdAndUpdate(created._id, { branch }, { returnDocument: "after" });
  const updated = await updateWarehouse(warehouse._id, { branch: "" }, null, null);
  assert.equal(updated.branch, null);
});
