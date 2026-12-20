import "dotenv/config";
import mongoose from "mongoose";
import { pathToFileURL } from "node:url";
import { repairMissingWarehouseBranchLinks } from "../src/RegionalService&controller/regionalService.js";

const normalizeMongoTarget = (value) => {
  const parsed = new URL(value);
  const database = parsed.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
  return `${parsed.protocol}//${parsed.hostname.toLowerCase()}/${database}`;
};

const run = async (args) => {
  const allowed = ["--apply", "--dry-run", "--confirm-production"];
  const unexpected = args.filter((arg) =>
    !allowed.includes(arg) && !arg.startsWith("--target=") && !arg.startsWith("--company=")
  );
  if (unexpected.length) throw new Error(`Unknown option: ${unexpected[0]}`);
  if (args.includes("--apply") && args.includes("--dry-run")) {
    throw new Error("Choose either --dry-run or --apply.");
  }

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

  await mongoose.connect(target === "production" ? productionUrl : testUrl);
  try {
    const companyArg = args.find((arg) => arg.startsWith("--company="));
    const companyId = companyArg ? companyArg.slice("--company=".length) : null;
    if (companyId && !mongoose.Types.ObjectId.isValid(companyId)) {
      throw new Error("--company must be a valid MongoDB ObjectId.");
    }
    const result = await repairMissingWarehouseBranchLinks({
      apply: args.includes("--apply"),
      companyId,
    });
    console.log(JSON.stringify({ target, ...result }, null, 2));
    if (!args.includes("--apply")) console.log("Dry run only. Re-run with --apply to link unambiguous warehouses.");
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
