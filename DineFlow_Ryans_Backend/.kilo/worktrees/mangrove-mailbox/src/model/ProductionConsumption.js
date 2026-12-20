import mongoose from "mongoose";

const productionConsumptionSchema = new mongoose.Schema(
  {
    productionOrder: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "ProductionOrder",
      required: true,
      index: true,
    },
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant", index: true },
    warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true, index: true },
    quantity: { type: Number, required: true, min: 0 },
    unitCost: { type: Number, default: 0, min: 0 },
    totalCost: { type: Number, default: 0, min: 0 },
    operation: {
      type: String,
      enum: ["consume", "scrap", "return-to-stock"],
      default: "consume",
      index: true,
    },
    batchNumber: { type: String, trim: true },
    expiryDate: Date,
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    recordedByName: String,
    recordedAt: { type: Date, default: Date.now, index: true },
    notes: String,
    idempotencyKey: { type: String, unique: true, sparse: true, index: true },
    referenceNumber: { type: String, trim: true },
  },
  { timestamps: true }
);

productionConsumptionSchema.index({ productionOrder: 1, operation: 1 });

export default mongoose.model("ProductionConsumption", productionConsumptionSchema);
