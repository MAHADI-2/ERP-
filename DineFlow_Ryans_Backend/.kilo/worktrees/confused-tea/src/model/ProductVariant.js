import mongoose from "mongoose";

const productVariantSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    name: { type: String, required: true, trim: true },
    sku: { type: String, required: true, unique: true, sparse: true, trim: true, index: true },
    barcode: { type: String, unique: true, sparse: true, trim: true, index: true },
    price: { type: Number, required: true, min: 0 },
    compareAt: { type: Number, default: 0, min: 0 },
    wholesale: { type: Number, default: 0, min: 0 },
    purchaseCost: { type: Number, default: 0, min: 0 },
    minSellingPrice: { type: Number, default: 0, min: 0 },
    stock: { type: Number, default: 0, min: 0 },
    minStockThreshold: { type: Number, default: 0, min: 0 },
    weight: { type: Number, default: 0 },
    dimensions: {
      length: { type: Number, default: 0 },
      width: { type: Number, default: 0 },
      height: { type: Number, default: 0 },
      unit: { type: String, enum: ["cm", "mm", "inch"], default: "cm" },
    },
    isActive: { type: Boolean, default: true },
    attributes: { type: Map, of: String }, // e.g. RAM: "16GB", Color: "Black"
  },
  { timestamps: true }
);

productVariantSchema.index({ product: 1, isActive: 1 });
productVariantSchema.index({ name: "text" });

export default mongoose.model("ProductVariant", productVariantSchema);
