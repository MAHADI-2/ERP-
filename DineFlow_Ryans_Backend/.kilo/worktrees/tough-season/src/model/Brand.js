import mongoose from "mongoose";

const brandSchema = new mongoose.Schema(
  {
    name: { type: String, required: [true, "Brand name is required"], unique: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true },
    logo: { type: String, default: "" },
    banner: { type: String, default: "" },
    description: { type: String, default: "" },
    website: { type: String, default: "" },
    country: { type: String, default: "" },
    // which categories this brand sells in (Laptop, Mobile, TV ...)
    categories: [{ type: mongoose.Schema.Types.ObjectId, ref: "Category" }],
    isFeatured: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
    metaTitle: { type: String, default: "" },
    metaDescription: { type: String, default: "" },
  },
  { timestamps: true }
);

brandSchema.index({ name: "text", description: "text" });

export default mongoose.model("Brand", brandSchema);
