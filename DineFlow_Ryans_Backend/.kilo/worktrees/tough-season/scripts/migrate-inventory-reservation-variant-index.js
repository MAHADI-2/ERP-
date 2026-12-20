import dotenv from "dotenv";
dotenv.config();

import mongoose from "mongoose";

const migrateInventoryReservationIndex = async () => {
  const collection = mongoose.connection.collection("inventoryReservations");
  const indexes = await collection.indexes();
  const legacyIndex = indexes.find((index) =>
    index.unique &&
    index.key.order === 1 &&
    index.key.product === 1 &&
    index.key.warehouse === 1 &&
    !Object.prototype.hasOwnProperty.call(index.key, "productVariant")
  );
  const variantIndexExists = indexes.some((index) =>
    index.unique &&
    index.key.order === 1 &&
    index.key.product === 1 &&
    index.key.productVariant === 1 &&
    index.key.warehouse === 1
  );

  if (legacyIndex) await collection.dropIndex(legacyIndex.name);
  if (!variantIndexExists) {
    await collection.createIndex(
      { order: 1, product: 1, productVariant: 1, warehouse: 1 },
      {
        unique: true,
        partialFilterExpression: { order: { $type: "objectId" } },
      },
    );
  }
  return { droppedLegacyIndex: Boolean(legacyIndex), variantIndexCreated: !variantIndexExists };
};

if (process.argv[1]?.endsWith("migrate-inventory-reservation-variant-index.js")) {
  if (!process.env.MONGO_URL) {
    console.error("MONGO_URL is required");
    process.exitCode = 1;
  } else {
    try {
      await mongoose.connect(process.env.MONGO_URL);
      console.log("Inventory reservation index migration complete:", await migrateInventoryReservationIndex());
    } catch (error) {
      console.error("Inventory reservation index migration failed:", error.message);
      process.exitCode = 1;
    } finally {
      await mongoose.disconnect();
    }
  }
}
