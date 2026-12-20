import mongoose from "mongoose";

// Coerce any value to a finite number so money fields are never null/string.
const toFiniteNumber = (value, fallback = 0) => {
  if (value === null || value === undefined || value === "") return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
};

const itemSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
    name: String,
    image: String,
    model: String,
    sku: String,
    specs: { type: Map, of: String },
    brand: { type: mongoose.Schema.Types.ObjectId, ref: "Brand" },
    category: { type: mongoose.Schema.Types.ObjectId, ref: "Category" },
    // Money/quantity snapshots must always be numbers: report aggregations
    // multiply them ($multiply throws on null/string operands). The cast is
    // enforced by the schema and the setter below.
    price: {
      type: Number,
      required: true,
      min: 0,
      set: (value) => toFiniteNumber(value, 0),
    },
    priceSource: { type: String, trim: true },
    wholesalePricing: { type: mongoose.Schema.Types.ObjectId, ref: "WholesalePricing" },
    purchaseCost: {
      type: Number,
      default: 0,
      min: 0,
      set: (value) => toFiniteNumber(value, 0),
    },
    costEstimated: { type: Boolean, default: false },
    qty: {
      type: Number,
      required: true,
      min: 1,
      set: (value) => toFiniteNumber(value, 1),
    },
    warrantyMonths: { type: Number, default: 0 },
    // Currency & exchange
    currency: { type: String, default: "BDT", uppercase: true },
    exchangeRate: { type: Number, default: 1, min: 0 }, // Rate at time of purchase (1 BDT = 1/rate USD etc.)
    originalPrice: { type: Number, min: 0 }, // Price in original currency
    displayPrice: { type: Number, min: 0 }, // Price converted to display currency
    taxRate: { type: Number, default: 0, set: (value) => toFiniteNumber(value, 0) }, // Percentage
    taxAmount: { type: Number, default: 0, set: (value) => toFiniteNumber(value, 0) }, // Absolute tax amount
    taxInclusive: { type: Boolean, default: false },
    taxCode: { type: String, trim: true },
    taxNature: { type: String, enum: ["VAT", "AIT", "CUSTOM"] },
    vatTaxRate: { type: Number, default: 0, min: 0 },
    vatTaxAmount: { type: Number, default: 0, min: 0 },
    aitTaxRate: { type: Number, default: 0, min: 0 },
    aitTaxAmount: { type: Number, default: 0, min: 0 },
    aitTaxInclusive: { type: Boolean, default: false },
    aitCollectAtCheckout: { type: Boolean, default: false },
    vatTaxCode: { type: String, trim: true },
    aitTaxCode: { type: String, trim: true },
    vatRegistrationNumber: { type: String, trim: true },
    mushakCode: { type: String, trim: true },
    aitWithholdingType: { type: String, enum: ["none", "source", "advance"] },
    // Shipping
    shippingRule: { type: String, default: "standard" },
  },
  { _id: false }
);

const orderSchema = new mongoose.Schema(
  {
    orderNumber: { type: String, unique: true, index: true },
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    items: [itemSchema],
    shippingAddress: {
      name: { type: String, required: true },
      email: String,
      phone: { type: String, required: true },
      address: { type: String, required: true },
      division: String,
      district: String,
      city: { type: String, required: true },
      area: String,
      addressType: { type: String, enum: ["Home", "Office"] },
    },
    warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", index: true },
    paymentMethod: {
      type: String,
      enum: ["COD", "CREDIT", "ONLINE", "SSLCOMMERZ", "BKASH", "NAGAD", "CARD", "INTERNATIONAL", "EMI"],
      default: "COD",
      index: true,
    },
    salesChannel: { type: String, enum: ["online", "staff", "pos", "direct-billing"], default: "online", index: true },
    posRegister: { type: String, trim: true },
    posSession: { type: String, trim: true },
    cashier: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    quotation: { type: mongoose.Schema.Types.ObjectId, ref: "CommercialDocument", index: true },
    paymentStatus: {
      type: String,
      enum: ["pending", "partial", "paid", "failed", "refund-pending", "refunded", "collected"],
      default: "pending",
      index: true,
    },
    orderStatus: {
      type: String,
      enum: [
        "pending",
        "confirmed",
        "processing",
        "packed",
        "ready-for-dispatch",
        "shipped",
        "out-for-delivery",
        "delivered",
        "picking",
        "cancelled",
        "returned",
        "refunded",
        "failed-delivery",
      ],
      default: "pending",
      index: true,
    },
    // Currency & exchange rate snapshot at order time (multi-currency orders).
    currency: { type: String, default: "BDT", uppercase: true, index: true },
    exchangeRate: { type: Number, default: 1, min: 0 },
    subtotal: { type: Number, default: 0, set: (value) => toFiniteNumber(value, 0) },
    shippingFee: { type: Number, default: 0, set: (value) => toFiniteNumber(value, 0) },
    discount: { type: Number, default: 0, set: (value) => toFiniteNumber(value, 0) },
    couponCode: String,
    total: { type: Number, default: 0, set: (value) => toFiniteNumber(value, 0) },
    taxBreakdown: {
      vatAmount: { type: Number, default: 0, min: 0 },
      aitAmount: { type: Number, default: 0, min: 0 },
      aitCollectedAmount: { type: Number, default: 0, min: 0 },
    },
    paidAmount: { type: Number, default: 0, min: 0 },
    customerGroup: { type: mongoose.Schema.Types.ObjectId, ref: "CustomerGroup" },
    emi: { bank: String, months: Number, monthlyAmount: Number, totalPayable: Number },
    tranId: String,
    note: String,
    // Exchange / replacement linkage
    isReplacement: { type: Boolean, default: false },
    replacementOf: { type: mongoose.Schema.Types.ObjectId, ref: "Return", index: true },
    // COD payment collection
    codPaymentCollected: { type: Boolean, default: false },
    codPaymentCollectedAt: Date,
    codPaymentCollectedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    codPaymentCollectedAmount: { type: Number, min: 0 },
    // Timestamps for delivery lifecycle
    deliveredAt: Date,
    shippedAt: Date,
    pickedAt: Date,
    // failed-delivery path
    failedDeliveryAt: Date,
    failedDeliveryCount: { type: Number, default: 0, min: 0 },
    lastFailedDeliveryReason: String,
    // cancellation audit
    cancelledAt: Date,
    cancellationReason: String,
    // stock lifecycle
    stockReserved: { type: Boolean, default: false },
    stockFinalized: { type: Boolean, default: false },
    returnQuantities: { type: Map, of: Number, default: {} },
    // Return window snapshot (from SystemSettings at delivery time)
    returnWindowDays: { type: Number, default: 7, min: 0 },
    returnDeadline: Date,
    // COD settlement bookkeeping (B6) - delivered never means money received
    codSettlementStatus: {
      type: String,
      enum: ["pending", "partial", "settled", "disputed"],
      default: "pending",
      index: true,
    },
    courierFee: { type: Number, default: 0, min: 0 },
    codSettledAmount: { type: Number, default: 0, min: 0 },
    codSettledAt: Date,
    // Follow-up eligibility (persisted, survives logout/login/refresh).
    // "pending" = follow-up still required for this order; "completed" = done.
    followUpStatus: { type: String, enum: ["pending", "completed"], default: "pending", index: true },
    followUpCompletedAt: Date,
    followUpCompletedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    followUpCompletedByName: String,
    // Audit trail of delivery-address corrections made during follow-up.
    // Only the order's delivery address is recorded here; the customer's
    // permanent/profile address (User.addresses) is never touched.
    deliveryAddressChanges: [
      {
        oldAddress: { type: Object, default: {} },
        newAddress: { type: Object, default: {} },
        changedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
        changedByName: String,
        changedAt: { type: Date, default: Date.now },
        note: String,
      },
    ],
    // idempotency
    idempotencyKey: { type: String, unique: true, sparse: true, index: true },
  },
  { timestamps: true }
);

orderSchema.index({ user: 1, createdAt: -1 });
orderSchema.index({ orderStatus: 1, paymentStatus: 1 });
orderSchema.index({ orderStatus: 1, paymentStatus: 1, createdAt: 1 });
orderSchema.index({ warehouse: 1, orderStatus: 1, updatedAt: 1 });

export default mongoose.model("Order", orderSchema);
