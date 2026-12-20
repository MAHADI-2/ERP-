import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { MongoMemoryServer } from "mongodb-memory-server";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import Warehouse from "../src/model/Warehouse.js";
import { repairMissingWarehouseBranchLinks } from "../src/RegionalService&controller/regionalService.js";

test("warehouse branch repair is dry-run-first, idempotent, and avoids ambiguous links", async () => {
  const mongod = await MongoMemoryServer.create();
  await mongoose.connect(mongod.getUri());
  try {
    const company = await Company.create({
      name: "Warehouse Repair Co",
      code: "WRC",
      defaultCurrency: "BDT",
      country: "Bangladesh",
      isActive: true,
    });
    const branch = await Branch.create({
      company: company._id,
      name: "Repair Branch",
      code: "REPAIR-BR",
      address: {
        city: "Dhaka",
        district: new mongoose.Types.ObjectId(),
        division: new mongoose.Types.ObjectId(),
      },
      isActive: true,
    });
    const warehouse = await Warehouse.create({
      company: company._id,
      name: "Unlinked Warehouse",
      code: "UNLINKED-WH",
      division: new mongoose.Types.ObjectId(),
      district: new mongoose.Types.ObjectId(),
      address: "Dhaka",
      isActive: true,
    });

    const dryRun = await repairMissingWarehouseBranchLinks({ companyId: company._id });
    assert.equal(dryRun.dryRun, true);
    assert.equal(dryRun.linked.length, 1);
    assert.equal(String(dryRun.linked[0].warehouseId), String(warehouse._id));
    assert.equal((await Warehouse.findById(warehouse._id)).branch, undefined);

    const applied = await repairMissingWarehouseBranchLinks({ apply: true, companyId: company._id });
    assert.equal(applied.dryRun, false);
    assert.equal(applied.linked.length, 1);
    assert.equal(String((await Warehouse.findById(warehouse._id)).branch), String(branch._id));
    const repeated = await repairMissingWarehouseBranchLinks({ apply: true, companyId: company._id });
    assert.equal(repeated.linked.length, 0);

    const ambiguousCompany = await Company.create({
      name: "Ambiguous Warehouse Co",
      code: "AWC",
      defaultCurrency: "BDT",
      country: "Bangladesh",
      isActive: true,
    });
    const branchData = (name, code) => ({
      company: ambiguousCompany._id,
      name,
      code,
      address: {
        city: "Dhaka",
        district: new mongoose.Types.ObjectId(),
        division: new mongoose.Types.ObjectId(),
      },
      isActive: true,
    });
    await Branch.create(branchData("Branch One", "AMB-BR1"));
    await Branch.create(branchData("Branch Two", "AMB-BR2"));
    const ambiguousWarehouse = await Warehouse.create({
      company: ambiguousCompany._id,
      name: "Ambiguous Warehouse",
      code: "AMB-WH",
      division: new mongoose.Types.ObjectId(),
      district: new mongoose.Types.ObjectId(),
      address: "Dhaka",
      isActive: true,
    });
    const ambiguous = await repairMissingWarehouseBranchLinks({ companyId: ambiguousCompany._id });
    assert.equal(ambiguous.linked.length, 0);
    assert.equal(ambiguous.unresolved.length, 1);
    assert.equal((await Warehouse.findById(ambiguousWarehouse._id)).branch, undefined);

    const invalidLinkWarehouse = await Warehouse.create({
      company: ambiguousCompany._id,
      branch: branch._id,
      name: "Invalid Branch Link Warehouse",
      code: "INVALID-LINK-WH",
      division: new mongoose.Types.ObjectId(),
      district: new mongoose.Types.ObjectId(),
      address: "Dhaka",
      isActive: true,
    });
    const invalidLink = await repairMissingWarehouseBranchLinks({ companyId: ambiguousCompany._id });
    assert.ok(invalidLink.unresolved.some(
      (item) => String(item.warehouseId) === String(invalidLinkWarehouse._id)
        && item.reason === "Linked branch belongs to a different company",
    ));
  } finally {
    await mongoose.disconnect();
    await mongod.stop();
  }
});
