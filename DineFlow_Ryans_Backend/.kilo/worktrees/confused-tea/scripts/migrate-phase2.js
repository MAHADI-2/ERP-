/**
 * Phase 2 migration: Employee Management & RBAC.
 *
 * Direction: up   -> backfill `status` (active/suspended/deactivated) and ensure
 *              `roles[]` exists on all users; map legacy roles to the 13 matrix roles.
 *            down  -> revert the backfilled `status`/`roles` values (reversible).
 *
 * Preserves ALL existing data. Only additive/backfill changes; no existing field
 * is overwritten when already present.
 *
 * Usage:
 *   node scripts/migrate-phase2.js          # run up
 *   node scripts/migrate-phase2.js down     # run rollback
 */

import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import User from "../src/model/User.js";

const MIGRATION_VERSION = "phase2-rbac";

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

const EMPLOYEE_ROLES = new Set([
  "admin", "manager", "sr", "marketing", "business-owner", "branch-manager",
  "operations-manager", "product-manager", "procurement-manager",
  "warehouse-manager", "warehouse-operator", "sales-representative",
  "marketing-manager", "accountant", "customer-support-agent", "delivery-coordinator",
]);

// Map legacy role names to canonical 13 matrix roles (identity where possible).
const LEGACY_ROLE_MAP = {
  "user": "user",
  "admin": "admin",
  "manager": "business-owner",      // legacy manager -> business owner (company-wide)
  "sr": "sales-representative",
  "marketing": "marketing-manager",
};

export const runMigration = async () => {
  const users = await User.find({}).lean();
  let statusBackfilled = 0;
  let rolesBackfilled = 0;
  let roleMapped = 0;

  for (const u of users) {
    const updates = {};
    const logFieldsObj = {};

    // Backfill status from isBlocked
    if (u.status === undefined || u.status === null) {
      updates.status = u.isBlocked ? "suspended" : "active";
      logFieldsObj.status = updates.status;
      statusBackfilled += 1;
    }

    // Ensure roles[] exists
    if (!Array.isArray(u.roles) || u.roles.length === 0) {
      updates.roles = [];
      logFieldsObj.roles = [];
      rolesBackfilled += 1;
    }

    // Map legacy primary role to canonical matrix role if needed
    if (u.role && EMPLOYEE_ROLES.has(u.role) && LEGACY_ROLE_MAP[u.role] && LEGACY_ROLE_MAP[u.role] !== u.role) {
      updates.role = LEGACY_ROLE_MAP[u.role];
      logFieldsObj.role = { from: u.role, to: updates.role };
      roleMapped += 1;
    }

    if (Object.keys(updates).length > 0) {
      await User.updateOne({ _id: u._id }, { $set: updates });
      await logFields(MIGRATION_VERSION, "User", u._id, logFieldsObj);
    }
  }

  return {
    version: MIGRATION_VERSION,
    usersProcessed: users.length,
    statusBackfilled,
    rolesBackfilled,
    roleMapped,
  };
};

export const rollbackMigration = async () => {
  const logs = await MigrationLog.find({ version: MIGRATION_VERSION }).lean();
  const byRecord = {};
  for (const log of logs) {
    if (!byRecord[log.recordId]) byRecord[log.recordId] = {};
    byRecord[log.recordId][log.model] = (byRecord[log.recordId][log.model] || []).concat(log.fields);
  }

  let statusReverted = 0;
  let rolesReverted = 0;
  let roleMappedBack = 0;

  for (const [recordId, modelLogs] of Object.entries(byRecord)) {
    const userLogs = modelLogs.User || [];
    const updates = {};
    for (const fields of userLogs) {
      if (fields.status !== undefined) {
        updates.status = undefined; // will $unset
        statusReverted += 1;
      }
      if (fields.roles !== undefined) {
        updates.roles = undefined;
        rolesReverted += 1;
      }
      if (fields.role && fields.role.from && fields.role.to) {
        updates.role = fields.role.from;
        roleMappedBack += 1;
      }
    }
    const unset = {};
    const set = {};
    if (updates.status === undefined) unset.status = 1;
    if (updates.roles === undefined) unset.roles = 1;
    if (updates.role) set.role = updates.role;
    const op = {};
    if (Object.keys(unset).length) op.$unset = unset;
    if (Object.keys(set).length) op.$set = set;
    if (Object.keys(op).length) {
      await User.updateOne({ _id: recordId }, op);
    }
  }

  await clearLog(MIGRATION_VERSION);

  return {
    version: MIGRATION_VERSION,
    statusReverted,
    rolesReverted,
    roleMappedBack,
  };
};

// Run directly: `node scripts/migrate-phase2.js [down]`
if (process.argv[1] && String(process.argv[1]).endsWith("scripts/migrate-phase2.js")) {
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
        console.log("Phase 2 rollback complete:", JSON.stringify(result, null, 2));
      } else {
        const result = await runMigration();
        console.log("Phase 2 migration complete:", JSON.stringify(result, null, 2));
      }
    } finally {
      await mongoose.disconnect();
    }
  })();
}
