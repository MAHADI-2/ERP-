import mongoose from "mongoose";

const supplierProductItemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
    supplierSku: { type: String, trim: true },
    supplierBarcode: { type: String, trim: true },
    costPrice: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "BDT", uppercase: true },
    leadTimeDays: { type: Number, default: 0, min: 0 },
    minimumOrderQuantity: { type: Number, default: 1, min: 1 },
    isPreferred: { type: Boolean, default: false },
    lastPurchasedAt: Date,
    lastPurchasePrice: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const supplierProductCatalogSchema = new mongoose.Schema(
  {
    supplier: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", required: true, index: true },
    items: [supplierProductItemSchema],
    catalogName: { type: String, trim: true },
    validFrom: Date,
    validTo: Date,
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

supplierProductCatalogSchema.index({ supplier: 1, "items.product": 1 }, { unique: true });

export default mongoose.model("SupplierProductCatalog", supplierProductCatalogSchema);
