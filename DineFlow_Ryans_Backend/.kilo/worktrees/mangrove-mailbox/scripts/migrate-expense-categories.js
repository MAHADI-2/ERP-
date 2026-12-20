/**
 * Migration: Expense categories.
 *
 * Direction: up   -> Find distinct free-text `category` values on Expense records
 *                    that have no `categoryId`, create ExpenseCategory documents
 *                    for each, and backfill `categoryId` on the Expense records.
 *            down  -> Revert: remove `categoryId` from Expense records that were
 *                    backfilled by this migration, and delete the created
 *                    ExpenseCategory documents (only those referenced by this migration).
 *
 * Usage:
 *   node scripts/migrate-expense-categories.js          # dry-run (default)
 *   node scripts/migrate-expense-categories.js --apply  # apply changes
 *   node scripts/migrate-expense-categories.js down     # rollback (requires --apply)
 */

import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import Expense from "../src/model/Expense.js";
import ExpenseCategory from "../src/model/ExpenseCategory.js";

const MIGRATION_VERSION = "expense-categories";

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

// Normalize a free-text category name into a canonical code.
const slugToCode = (name) => {
  const base = String(name || "")
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
  return base || "UNCATEGORIZED";
};

const makeUniqueCode = (used, code) => {
  let candidate = code;
  let n = 1;
  while (used.has(candidate)) {
    candidate = `${code}_${n}`;
    n += 1;
  }
  used.add(candidate);
  return candidate;
};

export const runMigration = async ({ apply = false } = {}) => {
  const expenses = await Expense.find({
    $or: [{ categoryId: { $exists: false } }, { categoryId: null }],
    category: { $exists: true, $ne: "" },
  }).lean();

  // Group distinct category names.
  const seenNames = new Set();
  const categories = [];
  for (const e of expenses) {
    if (e.category && !seenNames.has(e.category)) {
      seenNames.add(e.category);
      categories.push({ name: e.category });
    }
  }

  const usedCodes = new Set();
  const categoryMap = new Map(); // name -> { _id, code }
  const createdCategoryIds = [];

  for (const cat of categories) {
    const code = makeUniqueCode(usedCodes, slugToCode(cat.name));
    const existing = await ExpenseCategory.findOne({ code }).lean();
    if (existing) {
      categoryMap.set(cat.name, { _id: existing._id, code: existing.code, created: false });
      continue;
    }
    const doc = {
      name: cat.name,
      code,
      description: `Migrated from free-text category "${cat.name}"`,
      isActive: true,
    };
    if (apply) {
      const created = await ExpenseCategory.create(doc);
      categoryMap.set(cat.name, { _id: created._id, code, created: true });
      createdCategoryIds.push(created._id);
      await logFields(MIGRATION_VERSION, "ExpenseCategory", created._id, {
        name: cat.name,
        code,
        migratedFrom: "free-text",
      });
    } else {
      categoryMap.set(cat.name, { _id: null, code, created: true });
    }
  }

  let updatedExpenses = 0;
  for (const e of expenses) {
    const cat = categoryMap.get(e.category);
    if (!cat) continue;
    if (apply) {
      await Expense.updateOne({ _id: e._id }, { $set: { categoryId: cat._id } });
      await logFields(MIGRATION_VERSION, "Expense", e._id, {
        category: e.category,
        categoryId: cat._id,
        categoryCode: cat.code,
      });
    }
    updatedExpenses += 1;
  }

  return {
    version: MIGRATION_VERSION,
    dryRun: !apply,
    distinctCategoriesFound: categories.length,
    categoriesCreated: apply ? createdCategoryIds.length : categories.filter((c) => categoryMap.get(c.name)?.created).length,
    expensesUpdated: updatedExpenses,
    categories: Array.from(categoryMap.entries()).map(([name, info]) => ({ name, ...info })),
  };
};

export const rollbackMigration = async ({ apply = false } = {}) => {
  const logs = await MigrationLog.find({ version: MIGRATION_VERSION }).lean();
  const categoryLogs = logs.filter((l) => l.model === "ExpenseCategory");
  const expenseLogs = logs.filter((l) => l.model === "Expense");

  let categoriesDeleted = 0;
  let expensesReverted = 0;

  for (const log of categoryLogs) {
    if (apply) {
      await ExpenseCategory.deleteOne({ _id: log.recordId });
    }
    categoriesDeleted += 1;
  }

  for (const log of expenseLogs) {
    if (apply) {
      await Expense.updateOne({ _id: log.recordId }, { $unset: { categoryId: 1 } });
    }
    expensesReverted += 1;
  }

  if (apply) {
    await clearLog(MIGRATION_VERSION);
  }

  return {
    version: MIGRATION_VERSION,
    dryRun: !apply,
    categoriesDeleted,
    expensesReverted,
  };
};

// Run directly: `node scripts/migrate-expense-categories.js [--apply] [down]`
if (process.argv[1] && String(process.argv[1]).endsWith("scripts/migrate-expense-categories.js")) {
  (async () => {
    const MONGO_URL = process.env.MONGO_URL;
    if (!MONGO_URL) {
      console.error("MONGO_URL is required");
      process.exit(1);
    }
    await mongoose.connect(MONGO_URL);
    const args = process.argv.slice(2);
    const apply = args.includes("--apply");
    const direction = args.includes("down") ? "down" : "up";
    try {
      if (direction === "down") {
        const result = await rollbackMigration({ apply });
        console.log("Expense categories migration rollback:", JSON.stringify(result, null, 2));
      } else {
        const result = await runMigration({ apply });
        console.log("Expense categories migration:", JSON.stringify(result, null, 2));
        if (!apply) {
          console.log("\nDRY-RUN complete. Re-run with --apply to execute changes.");
        }
      }
    } finally {
      await mongoose.disconnect();
    }
  })();
}
