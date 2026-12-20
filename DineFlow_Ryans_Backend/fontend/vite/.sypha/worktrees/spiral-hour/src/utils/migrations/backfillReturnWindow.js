import Order from "../model/Order.js";
import SystemSetting from "../model/SystemSetting.js";
import { auditLog } from "../utils/auditLogger.js";
import { connectTestDatabase, disconnect } from "./scopedTestMongo.js";

/**
 * MIGRATION (Stage B / B3): backfill deliveredAt + return window on old orders.
 *
 * Dry-run first (default):
 *   node src/utils/migrations/backfillReturnWindow.js --target=test
 * Apply:
 *   node src/utils/migrations/backfillReturnWindow.js --target=test --apply
 *
 * Only runs against MONGO_URL_TEST (see scopedTestMongo.js); it throws when
 * MONGO_URL_TEST is missing or equals MONGO_URL.
 *
 * What it does, per delivered order missing deliveredAt:
 *   - deliveredAt is taken from the newest OrderStatusHistory "delivered"
 *     entry, else from the order's updatedAt/createdAt;
 *   - returnWindowDays is snapshotted from SystemSettings
 *     (key "return.windowDays", default 7);
 *   - returnDeadline = deliveredAt + returnWindowDays.
 * Nothing is written unless --apply is passed.
 */

const DEFAULT_RETURN_WINDOW_DAYS = 7;

const readWindowDays = async () => {
  const doc =
    (await SystemSetting.findOne({
      key: "return.windowDays",
      isActive: { $ne: false },
    }).lean()) ||
    (await SystemSetting.findOne({
      key: "returnWindowDays",
      isActive: { $ne: false },
    }).lean());
  const parsed = Number(doc?.value);
  return Number.isFinite(parsed) && parsed > 0
    ? parsed
    : DEFAULT_RETURN_WINDOW_DAYS;
};

/**
 * Convert an Order into the backfill patch, or null when nothing is needed.
 * Exported so the automated tests can verify the conversion without a DB.
 */
export const buildBackfillPatch = (order, { deliveredAt, windowDays }) => {
  const patch = {};
  if (!order.deliveredAt) patch.deliveredAt = deliveredAt;
  if (!order.returnWindowDays) patch.returnWindowDays = windowDays;
  if (!order.returnDeadline && (patch.deliveredAt || order.deliveredAt)) {
    const base = new Date(patch.deliveredAt || order.deliveredAt);
    patch.returnDeadline = new Date(
      base.getTime() + windowDays * 24 * 60 * 60 * 1000,
    );
  }
  if (!order.codSettlementStatus && order.paymentMethod === "COD") {
    patch.codSettlementStatus = order.codPaymentCollected
      ? "settled"
      : "pending";
  }
  return patch;
};

export const run = async ({
  apply = process.argv.includes("--apply"),
} = {}) => {
  const { dbName } = await connectTestDatabase();
  const windowDays = await readWindowDays();
  const OrderStatusHistory = (await import("../model/OrderStatusHistory.js"))
    .default;

  const orders = await Order.find({
    orderStatus: "delivered",
    $or: [
      { deliveredAt: { $exists: false } },
      { deliveredAt: null },
      { returnDeadline: { $exists: false } },
      { returnDeadline: null },
    ],
  }).lean();

  console.log(
    `[backfillReturnWindow] db=${dbName} mode=${apply ? "APPLY" : "DRY-RUN"} window=${windowDays}d orders=${orders.length}`,
  );

  const report = {
    scanned: orders.length,
    updated: 0,
    skipped: 0,
    samples: [],
  };
  for (const order of orders) {
    const history = await OrderStatusHistory.findOne({
      order: order._id,
      status: "delivered",
    })
      .sort({ occurredAt: -1 })
      .lean();
    const deliveredAt =
      history?.occurredAt || order.updatedAt || order.createdAt;
    const patch = buildBackfillPatch(order, { deliveredAt, windowDays });
    if (!Object.keys(patch).length) {
      report.skipped += 1;
      continue;
    }
    if (report.samples.length < 20) {
      report.samples.push({ orderNumber: order.orderNumber, patch });
    }
    if (apply) {
      await Order.updateOne({ _id: order._id }, { $set: patch });
      try {
        await auditLog({
          user: null,
          action: "migration.backfillReturnWindow",
          entity: "Order",
          entityId: order._id,
          changes: { orderNumber: order.orderNumber, ...patch },
        });
      } catch {
        /* audit is best-effort */
      }
    }
    report.updated += 1;
  }

  console.log(JSON.stringify(report, null, 2));
  if (!apply)
    console.log("Dry-run only. Re-run with --apply to write changes.");
  await disconnect();
  return report;
};

const isDirectRun =
  process.argv[1] &&
  process.argv[1].replace(/\\/g, "/").endsWith("backfillReturnWindow.js");
if (isDirectRun) {
  run().catch((err) => {
    console.error(`Migration aborted: ${err.message}`);
    process.exit(1);
  });
}
