import mongoose from "mongoose";
import { markProductCacheInvalidation } from "../utils/productCacheInvalidation.js";

const batchSchema = new mongoose.Schema(
  {
    batchNumber: { type: String, required: true, trim: true },
    serialNumbers: [String],
    quantityReceived: { type: Number, default: 0, min: 0 },
    quantityAvailable: { type: Number, default: 0, min: 0 },
    quantityDamaged: { type: Number, default: 0, min: 0 },
    expiryDate: Date,
    manufactureDate: Date,
    costPrice: { type: Number, default: 0, min: 0 },
    source: { type: String, enum: ["grn", "adjustment", "transfer", "return"], default: "grn" },
    referenceId: { type: mongoose.Schema.Types.ObjectId },
    receivedAt: Date,
  },
  { _id: false }
);

const inventorySchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant", index: true },
    warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true, index: true },
    physicalStock: { type: Number, default: 0, min: 0 },
    reservedStock: { type: Number, default: 0, min: 0 },
    inTransitStock: { type: Number, default: 0, min: 0 },
    damagedStock: { type: Number, default: 0, min: 0 },
    minStockThreshold: { type: Number, default: 0, min: 0 },
    reorderLevel: { type: Number, default: 0, min: 0 },
    batches: [batchSchema],
  },
  { timestamps: true }
);

inventorySchema.index({ product: 1, warehouse: 1, productVariant: 1 }, { unique: true });
inventorySchema.index({ warehouse: 1, physicalStock: 1 });
inventorySchema.index({ "batches.expiryDate": 1 });

inventorySchema.virtual("availableStock").get(function () {
  return Math.max(0, this.physicalStock - this.reservedStock - this.inTransitStock);
});

inventorySchema.virtual("totalStockValue").get(function () {
  return this.batches.reduce((sum, b) => sum + b.quantityAvailable * b.costPrice, 0);
});

inventorySchema.post("save", async function () {
  await markProductCacheInvalidation(this.$session());
});

inventorySchema.post("updateOne", async function () {
  await markProductCacheInvalidation(this.getOptions().session);
});

inventorySchema.post("findOneAndUpdate", async function (document) {
  if (document) await markProductCacheInvalidation(this.getOptions().session);
});

export default mongoose.model("Inventory", inventorySchema);
