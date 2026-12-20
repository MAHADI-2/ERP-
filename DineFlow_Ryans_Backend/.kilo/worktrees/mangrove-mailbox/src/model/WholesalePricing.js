import mongoose from "mongoose";

const wholesalePricingSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    customerGroup: { type: mongoose.Schema.Types.ObjectId, ref: "CustomerGroup" },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
    price: { type: Number, required: true, min: 0 },
    currency: { type: String, default: "BDT", uppercase: true },
    minimumOrderQuantity: { type: Number, default: 1, min: 1 },
    validFrom: Date,
    validTo: Date,
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

wholesalePricingSchema.index(
  { company: 1, product: 1, productVariant: 1, customerGroup: 1, currency: 1 },
  { unique: true, partialFilterExpression: { customerGroup: { $type: "objectId" } } }
);
wholesalePricingSchema.index(
  { company: 1, product: 1, productVariant: 1, customer: 1, currency: 1 },
  { unique: true, partialFilterExpression: { customer: { $type: "objectId" } } }
);
wholesalePricingSchema.index({ company: 1, isActive: 1 });

export default mongoose.model("WholesalePricing", wholesalePricingSchema);
