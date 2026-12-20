import mongoose from "mongoose";

const inventoryReservationSchema = new mongoose.Schema(
  {
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order" },
    referenceType: { type: String, enum: ["order", "manual"], required: true },
    referenceId: { type: mongoose.Schema.Types.ObjectId },
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant", default: null },
    warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true },
    quantity: { type: Number, required: true, min: 1 },
    batchAllocations: [{
      batchNumber: { type: String, required: true },
      quantity: { type: Number, required: true, min: 1 },
    }],
    referenceKey: { type: String, required: true, unique: true },
    status: { type: String, enum: ["reserved", "released", "consumed"], default: "reserved", index: true },
    reservedAt: { type: Date, default: Date.now, required: true },
    releasedAt: Date,
    consumedAt: Date,
  },
  { timestamps: true, collection: "inventoryReservations" }
);

inventoryReservationSchema.index(
  { order: 1, product: 1, productVariant: 1, warehouse: 1 },
  { unique: true, partialFilterExpression: { order: { $type: "objectId" } } }
);
inventoryReservationSchema.index({ warehouse: 1, status: 1, reservedAt: -1 });

export default mongoose.model("InventoryReservation", inventoryReservationSchema);
