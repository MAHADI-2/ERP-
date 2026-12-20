import mongoose from "mongoose";

const bomComponentSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
    name: { type: String, required: true, trim: true },
    sku: { type: String, trim: true },
    unit: { type: String, default: "pcs", trim: true },
    quantityRequired: { type: Number, required: true, min: 0.01 },
    scrapPercentage: { type: Number, default: 0, min: 0, max: 100 },
  },
  { _id: true }
);

const productBomSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant", index: true },
    name: { type: String, required: true, trim: true },
    version: { type: String, required: true, trim: true, default: "1.0" },
    isActive: { type: Boolean, default: true },
    outputQuantity: { type: Number, required: true, min: 0.01, default: 1 },
    outputUnit: { type: String, default: "pcs", trim: true },
    components: [bomComponentSchema],
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: String,
    notes: String,
  },
  { timestamps: true }
);

productBomSchema.index({ product: 1, isActive: 1 });

export default mongoose.model("ProductBom", productBomSchema);
