import mongoose from "mongoose";

const customerGroupSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true, index: true },
    tier: { type: String, enum: ["retail", "wholesale", "vip"], default: "retail", index: true },
    description: { type: String, default: "", trim: true },
    discountPercent: { type: Number, default: 0, min: 0, max: 100 },
    isWholesale: { type: Boolean, default: false },
    minimumOrderQuantity: { type: Number, default: 1, min: 1 },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

customerGroupSchema.pre("validate", function () {
  if (this.isModified("tier")) {
    this.isWholesale = this.tier === "wholesale";
  } else if (this.isWholesale) {
    this.tier = "wholesale";
  } else {
    this.tier = this.tier || "retail";
  }
});

customerGroupSchema.index({ company: 1, code: 1 }, { unique: true });

export default mongoose.model("CustomerGroup", customerGroupSchema);
