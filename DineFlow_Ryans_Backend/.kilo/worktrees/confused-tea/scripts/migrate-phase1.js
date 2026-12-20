/**
 * Phase 1 migration: Enterprise Foundation & Company Configuration.
 *
 * Direction: up  -> add company/branch scoping (nullable, preserves existing data)
 *            down -> revert the backfilled company/branch values (reversible)
 *
 * Preserves ALL existing data. Only nullable fields are added/backfilled;
 * no existing field is overwritten when already present. Records that already
 * had a company/branch are left untouched and NOT logged for rollback.
 *
 * Usage:
 *   node scripts/migrate-phase1.js          # run up
 *   node scripts/migrate-phase1.js down     # run rollback
 */

import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import Company from "../src/model/Company.js";
import Branch from "../src/model/Branch.js";
import Warehouse from "../src/model/Warehouse.js";
import Product from "../src/model/Product.js";
import Order from "../src/model/Order.js";
import SystemSetting from "../src/model/SystemSetting.js";
import { ensureDefaultSettings, DEFAULT_SETTINGS } from "../src/utils/systemSettings.js";

const MIGRATION_VERSION = "phase1-foundation";

const MigrationLogSchema = new mongoose.Schema({
  version: { type: String, required: true, index: true },
  model: { type: String, required: true, index: true },
  recordId: { type: mongoose.Schema.Types.ObjectId, required: true, index: true },
  fields: { type: Object, default: {} },
  createdAt: { type: Date, default: Date.now },
});
MigrationLogSchema.index({ version: 1, model: 1, recordId: 1 }, { unique: true });
const MigrationLog = mongoose.models.MigrationLog || mongoose.model("MigrationLog", MigrationLogSchema);

const logFields = (version, model, recordId, fields) =>
  MigrationLog.updateOne(
    { version, model, recordId },
    { $setOnInsert: { version, model, recordId, fields } },
    { upsert: true },
  );

const clearLog = (version) => MigrationLog.deleteMany({ version });

const getDefaultCompany = async () => {
  let company = await Company.findOne({ isActive: true }).sort({ createdAt: 1 });
  if (!company) {
    company = await Company.create({
      name: "Default Company",
      code: "DEFAULT",
      defaultCurrency: "BDT",
      country: "Bangladesh",
      isActive: true,
    });
  }
  return company;
};

const getDefaultBranch = async (companyId) => {
  return Branch.findOne({ company: companyId, isActive: true }).sort({ createdAt: 1 });
};

export const runMigration = async () => {
  const company = await getDefaultCompany();
  await logFields(MIGRATION_VERSION, "Company", company._id, { companyId: company._id });
  const defaultBranch = await getDefaultBranch(company._id);

  // --- Warehouse: backfill company + branch where missing ---
  const whMissing = await Warehouse.find({ company: { $exists: false } }).or([{ company: null }, { company: { $exists: false } }]).lean();
  const whUpdated = [];
  for (const wh of whMissing) {
    const update = { company: company._id };
    if (defaultBranch) update.branch = defaultBranch._id;
    await Warehouse.updateOne({ _id: wh._id }, { $set: update });
    whUpdated.push({ recordId: wh._id, fields: { company: company._id, branch: defaultBranch ? defaultBranch._id : null } });
  }
  for (const entry of whUpdated) {
    await logFields(MIGRATION_VERSION, "Warehouse", entry.recordId, entry.fields);
  }

  // --- Product: backfill company where missing ---
  const prodMissing = await Product.find({ $or: [{ company: null }, { company: { $exists: false } }] }).lean();
  for (const p of prodMissing) {
    await Product.updateOne({ _id: p._id }, { $set: { company: company._id } });
    await logFields(MIGRATION_VERSION, "Product", p._id, { company: company._id });
  }

  // --- Order: backfill company where missing ---
  const orderMissing = await Order.find({ $or: [{ company: null }, { company: { $exists: false } }] }).lean();
  for (const o of orderMissing) {
    await Order.updateOne({ _id: o._id }, { $set: { company: company._id } });
    await logFields(MIGRATION_VERSION, "Order", o._id, { company: company._id });
  }

  // --- Seed canonical default system settings for the default company ---
  await ensureDefaultSettings(company._id);

  return {
    version: MIGRATION_VERSION,
    company: { id: company._id, name: company.name },
    defaultBranch: defaultBranch ? { id: defaultBranch._id, code: defaultBranch.code } : null,
    warehousesBackfilled: whUpdated.length,
    productsBackfilled: prodMissing.length,
    ordersBackfilled: orderMissing.length,
  };
};

export const rollbackMigration = async () => {
  const logs = await MigrationLog.find({ version: MIGRATION_VERSION }).lean();
  const byModel = {};
  for (const log of logs) {
    if (!byModel[log.model]) byModel[log.model] = [];
    byModel[log.model].push(log);
  }

  let companyId = null;
  const companyLog = (byModel.Company || []).find((l) => l.fields && l.fields.companyId);
  if (companyLog) companyId = companyLog.fields.companyId;

  // Revert Warehouse company/branch
  for (const entry of (byModel.Warehouse || [])) {
    await Warehouse.updateOne({ _id: entry.recordId }, { $unset: { company: 1, branch: 1 } });
  }
  // Revert Product company
  for (const entry of (byModel.Product || [])) {
    await Product.updateOne({ _id: entry.recordId }, { $unset: { company: 1 } });
  }
  // Revert Order company
  for (const entry of (byModel.Order || [])) {
    await Order.updateOne({ _id: entry.recordId }, { $unset: { company: 1 } });
  }

  // Remove default system settings we seeded for the migrated company
  if (companyId) {
    for (const key of Object.keys(DEFAULT_SETTINGS)) {
      await SystemSetting.deleteOne({ company: companyId, key });
    }
  }

  await clearLog(MIGRATION_VERSION);

  return {
    version: MIGRATION_VERSION,
    warehousesReverted: (byModel.Warehouse || []).length,
    productsReverted: (byModel.Product || []).length,
    ordersReverted: (byModel.Order || []).length,
  };
};

// Run directly: `node scripts/migrate-phase1.js [down]`
if (process.argv[1] && String(process.argv[1]).endsWith("scripts/migrate-phase1.js")) {
  (async () => {
    const MONGO_URL = process.env.MONGO_URL;
    if (!MONGO_URL) {
      console.error("MONGO_URL is required");
      process.exit(1);
    }
    await mongoose.connect(MONGO_URL);
    const direction = process.argv[2] || "up";
    try {
      if (direction === "down") {
        const result = await rollbackMigration();
        console.log("Phase 1 rollback complete:", JSON.stringify(result, null, 2));
      } else {
        const result = await runMigration();
        console.log("Phase 1 migration complete:", JSON.stringify(result, null, 2));
      }
    } finally {
      await mongoose.disconnect();
    }
  })();
}
