import mongoose from "mongoose";
import Order from "../model/Order.js";
import OrderStatusHistory from "../model/OrderStatusHistory.js";
import config from "../config.js";
import { auditLog } from "../utils/auditLogger.js";

/**
 * Migration: Backfill deliveredAt for orders that are already delivered
 * but have no deliveredAt timestamp.
 *
 * Reads deliveredAt from OrderStatusHistory where status === "delivered".
 * Falls back to createdAt if no history entry exists.
 *
 * DRY-RUN: Set DRY_RUN=true to only report what would change without modifying.
 * APPLY: Set DRY_RUN=false to actually apply changes.
 *
 * Usage: DRY_RUN=true node src/utils/migrations/backfillDeliveredAt.js
 *        DRY_RUN=false node src/utils/migrations/backfillDeliveredAt.js
 */

const DRY_RUN = process.env.DRY_RUN !== "false"; // default: dry-run

const run = async () => {
  await mongoose.connect(config.MONGO_URL);
  console.log(`Migration: Backfill deliveredAt (DRY_RUN=${DRY_RUN})`);

  // Find delivered orders missing deliveredAt
  const orders = await Order.find({
    orderStatus: "delivered",
    $or: [{ deliveredAt: { $exists: false } }, { deliveredAt: null }],
  }).lean();

  console.log(`Found ${orders.length} delivered order(s) missing deliveredAt`);

  let applied = 0;
  let skipped = 0;

  for (const order of orders) {
    // Look for the most recent "delivered" status history entry
    const history = await OrderStatusHistory.findOne({ order: order._id, status: "delivered" })
      .sort({ occurredAt: -1 })
      .lean();

    let deliveredAt = null;
    if (history && history.occurredAt) {
      deliveredAt = history.occurredAt;
    } else {
      // Fall back to order's createdAt
      deliveredAt = order.createdAt;
      skipped++;
    }

    if (DRY_RUN) {
      console.log(`  [DRY-RUN] Order ${order.orderNumber}: would set deliveredAt = ${deliveredAt} (source: ${history ? "status-history" : "createdAt-fallback"})`);
    } else {
      await Order.updateOne({ _id: order._id }, { $set: { deliveredAt } });
      try {
        await auditLog({
          user: null,
          action: "migration.backfillDeliveredAt",
          entity: "Order",
          entityId: order._id,
          changes: { orderNumber: order.orderNumber, deliveredAt, source: history ? "status-history" : "createdAt-fallback" },
        });
      } catch (e) {
        // audit log is best-effort
      }
      applied++;
    }
  }

  console.log(`\nMigration complete: ${applied} applied, ${skipped} used createdAt fallback`);
  if (DRY_RUN) {
    console.log("\nThis was a DRY-RUN. To apply, run: DRY_RUN=false node src/utils/migrations/backfillDeliveredAt.js");
  }

  await mongoose.disconnect();
};

run().catch((err) => {
  console.error("Migration failed:", err.message);
  process.exit(1);
});

export default run;