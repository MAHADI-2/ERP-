import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";
import OrderStatusHistory from "../src/model/OrderStatusHistory.js";

const migrateOrderHistory = async () => {
  const orders = mongoose.connection.collection("orders");
  const session = await mongoose.startSession();
  let migratedOrders = 0;
  let migratedEvents = 0;

  try {
    for await (const order of orders.find({ statusHistory: { $type: "array" } })) {
      const entries = Array.isArray(order.statusHistory) ? order.statusHistory : [];
      const eventCount = await session.withTransaction(async () => {
        let insertedEvents = 0;
        for (const [index, entry] of entries.entries()) {
          if (!entry?.status) {
            throw new Error(`Order ${order._id} has a history event without a status`);
          }
          const occurredAt = new Date(entry.at || order.createdAt || Date.now());
          const idempotencyKey = `legacy-order-status:${order._id}:${entry._id || index}`;
          const inserted = await OrderStatusHistory.updateOne(
            { idempotencyKey },
            {
              $setOnInsert: {
                order: order._id,
                status: entry.status,
                note: entry.note,
                actor: entry.employee,
                actorName: entry.employeeName,
                occurredAt,
                sourceEventId: entry._id,
                idempotencyKey,
              },
            },
            { upsert: true, session },
          );
          if (inserted.upsertedCount) insertedEvents += 1;
        }

        await orders.updateOne(
          { _id: order._id },
          { $unset: { statusHistory: "" } },
          { session },
        );
        return insertedEvents;
      });
      migratedEvents += eventCount || 0;
      migratedOrders += 1;
    }
  } finally {
    await session.endSession();
  }

  return { migratedOrders, migratedEvents };
};

if (process.argv[1]?.endsWith("migrate-order-status-history.js")) {
  if (!process.env.MONGO_URL) {
    console.error("MONGO_URL is required");
    process.exitCode = 1;
  } else {
    try {
      await mongoose.connect(process.env.MONGO_URL);
      console.log("Order history migration complete:", await migrateOrderHistory());
    } catch (error) {
      console.error("Order history migration failed:", error.message);
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
    }
  }
}
