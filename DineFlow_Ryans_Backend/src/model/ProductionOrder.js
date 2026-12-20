import mongoose from "mongoose";

const productionOrderItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
    plannedQuantity: { type: Number, required: true, min: 0.01 },
    producedQuantity: { type: Number, default: 0, min: 0 },
    scrappedQuantity: { type: Number, default: 0, min: 0 },
    unitCost: { type: Number, default: 0, min: 0 },
    totalCost: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const productionOrderSchema = new mongoose.Schema(
  {
    productionOrderNumber: { type: String, required: true, unique: true, index: true },
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant", index: true },
    bom: { type: mongoose.Schema.Types.ObjectId, ref: "ProductBom", required: true },
    plannedQuantity: { type: Number, required: true, min: 0.01 },
    producedQuantity: { type: Number, default: 0, min: 0 },
    scrappedQuantity: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: [
        "draft",
        "pending-material-reservation",
        "material-reserved",
        "in-progress",
        "completed",
        "cancelled",
      ],
      default: "draft",
      index: true,
    },
    sourceWarehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true, index: true },
    destinationWarehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true, index: true },
    plannedStartDate: Date,
    plannedEndDate: Date,
    actualStartDate: Date,
    actualEndDate: Date,
    items: [productionOrderItemSchema],
    totalMaterialCost: { type: Number, default: 0, min: 0 },
    totalProductionCost: { type: Number, default: 0, min: 0 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: String,
    completedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    completedByName: String,
    notes: String,
    idempotencyKey: { type: String, unique: true, sparse: true, index: true },
  },
  { timestamps: true }
);

productionOrderSchema.index({ sourceWarehouse: 1, status: 1 });
productionOrderSchema.index({ destinationWarehouse: 1, status: 1 });

export default mongoose.model("ProductionOrder", productionOrderSchema);
