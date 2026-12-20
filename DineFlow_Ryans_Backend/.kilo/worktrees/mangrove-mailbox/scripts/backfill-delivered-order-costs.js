import "dotenv/config";
import mongoose from "mongoose";
import { pathToFileURL } from "node:url";
import { backfillDeliveredOrderCosts } from "../src/FinanceService&controller/deliveredOrderCostBackfill.js";

const normalizeMongoTarget = (value) => {
  const parsed = new URL(value);
  const database = parsed.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
  return `${parsed.protocol}//${parsed.hostname.toLowerCase()}/${database}`;
};

const run = async (args) => {
  const unexpected = args.filter((arg) =>
    !["--apply", "--dry-run", "--confirm-production"].includes(arg) &&
    !arg.startsWith("--target=")
  );
  if (unexpected.length) throw new Error(`Unknown option: ${unexpected[0]}`);

  const apply = args.includes("--apply");
  const dryRun = args.includes("--dry-run");
  if (apply && dryRun) throw new Error("Choose either --dry-run or --apply.");
  const targetArg = args.find((arg) => arg.startsWith("--target="));
  const target = targetArg ? targetArg.slice("--target=".length) : "test";
  if (!["test", "production"].includes(target)) {
    throw new Error("Use --target=test or --target=production.");
  }

  const testUrl = process.env.MONGO_URL_TEST;
  const productionUrl = process.env.MONGO_URL;
  if (!testUrl && target === "test") throw new Error("MONGO_URL_TEST is required for test runs.");
  if (!productionUrl && target === "production") throw new Error("MONGO_URL is required for production runs.");
  if (target === "production" && !args.includes("--confirm-production")) {
    throw new Error("Production requires explicit approval: pass --confirm-production.");
  }
  if (testUrl && productionUrl && normalizeMongoTarget(testUrl) === normalizeMongoTarget(productionUrl)) {
    throw new Error("Refusing to run: MONGO_URL_TEST points to the same database as MONGO_URL.");
  }

  const mongoUrl = target === "production" ? productionUrl : testUrl;
  await mongoose.connect(mongoUrl);
  try {
    const result = await backfillDeliveredOrderCosts({ apply });
    console.log(JSON.stringify({ target, ...result }, null, 2));
    if (!apply) console.log("Dry run only. Re-run with --apply to write eligible cost snapshots.");
  } finally {
    await mongoose.disconnect();
  }
};

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  run(process.argv.slice(2)).catch((error) => {
    console.error(error.message || error);
    process.exitCode = 1;
  });
}
