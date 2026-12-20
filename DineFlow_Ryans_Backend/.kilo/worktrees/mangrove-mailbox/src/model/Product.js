import mongoose from "mongoose";

// used by PC Builder compatibility checker
const compatSchema = new mongoose.Schema(
  {
    socket: String,
    supportedSockets: [String],
    ramType: String,
    formFactor: String,
    supportedFormFactors: [String],
    wattage: Number,
    tdp: Number,
    lengthMm: Number,
    maxGpuLengthMm: Number,
  },
  { _id: false }
);

const productVariantSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true }, // e.g. "16GB RAM / 512GB SSD"
    sku: { type: String, required: true, trim: true, index: true },
    barcode: { type: String, trim: true, index: true },
    price: { type: Number, required: true, min: 0 },
    purchaseCost: { type: Number, default: 0, min: 0 },
    minSellingPrice: { type: Number, default: 0, min: 0 },
    stock: { type: Number, default: 0, min: 0 },
    weight: { type: Number, default: 0 },
    dimensions: {
      length: { type: Number, default: 0 },
      width: { type: Number, default: 0 },
      height: { type: Number, default: 0 },
      unit: { type: String, enum: ["cm", "mm", "inch"], default: "cm" },
    },
    isActive: { type: Boolean, default: true },
  },
  { _id: false }
);

const taxConfigSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["percent", "fixed"], default: "percent" },
    value: { type: Number, default: 0, min: 0 },
    inclusive: { type: Boolean, default: false },
  },
  { _id: false }
);

const dimensionSchema = new mongoose.Schema(
  {
    length: { type: Number, default: 0 },
    width: { type: Number, default: 0 },
    height: { type: Number, default: 0 },
    unit: { type: String, enum: ["cm", "mm", "inch"], default: "cm" },
    weight: { type: Number, default: 0 },
    weightUnit: { type: String, enum: ["kg", "g", "lb"], default: "kg" },
  },
  { _id: false }
);

const productSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true },
    sku: { type: String, unique: true, sparse: true, trim: true, index: true },
    barcode: { type: String, unique: true, sparse: true, trim: true, index: true },
    productCode: { type: String, unique: true, sparse: true, trim: true },
    brand: { type: mongoose.Schema.Types.ObjectId, ref: "Brand", index: true },
    category: { type: mongoose.Schema.Types.ObjectId, ref: "Category", index: true },
    subcategory: { type: mongoose.Schema.Types.ObjectId, ref: "Category", index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    shortDescription: { type: String, default: "" },
    description: { type: String, default: "" },
    price: { type: Number, required: true, min: 0 },
    compareAt: { type: Number, default: 0, min: 0 },
    wholesale: { type: Number, default: 0, min: 0 },
    discountPrice: { type: Number, default: 0, min: 0 },
    minSellingPrice: { type: Number, default: 0, min: 0 },
    purchaseCost: { type: Number, default: 0, min: 0 },
    tax: taxConfigSchema,
    stock: { type: Number, default: 0, min: 0 },
    minStockThreshold: { type: Number, default: 0, min: 0 },
    reorderLevel: { type: Number, default: 0, min: 0 },
    images: [String],
    tags: [String],
    specs: { type: Map, of: String },
    specifications: [{ _id: false, label: { type: String, required: true }, value: { type: String, default: "" } }],
    dimensions: dimensionSchema,
    warrantyMonths: { type: Number, default: 0 },
    emiAvailable: { type: Boolean, default: false },
    isFeatured: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    allowPreOrder: { type: Boolean, default: false },
    variants: [productVariantSchema],
    // Approval workflow
    status: {
      type: String,
      enum: ["draft", "pending-approval", "approved", "published", "rejected", "archived", "suspended"],
      default: "draft",
      index: true,
    },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedAt: Date,
    rejectionReason: String,
    // Supplier / procurement
    preferredSupplier: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier" },
    defaultWarehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse" },
    // Sales tracking
    sold: { type: Number, default: 0 },
    ratingAvg: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    flashSale: {
      price: Number,
      startsAt: Date,
      endsAt: Date,
    },
    componentType: {
      type: String,
      enum: ["cpu", "motherboard", "ram", "gpu", "ssd", "hdd", "psu", "case", "keyboard", "mouse", "monitor", "cooler", "case-fan", "ups", "optical-drive", "other", null],
      default: null,
      index: true,
    },
    compat: compatSchema,
    ccSlot: { type: String, enum: ["camera", "recorder", "storage", "power", "connector", "cable", "display", "keyboard", "router", "other", null], default: null, index: true },
    ccType: { type: String, default: "", trim: true, lowercase: true },
  },
  { timestamps: true }
);

productSchema.index({ name: "text", tags: "text", shortDescription: "text" });
productSchema.index({ status: 1, isActive: 1 });
productSchema.index({ preferredSupplier: 1 });

export default mongoose.model("Product", productSchema);
