import mongoose from "mongoose";

// Product page "QUESTION & ANSWER" tab (ECOM: name + question, answered by staff)
const questionSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    question: { type: String, required: true, trim: true, maxlength: 500 },
    answer: { type: String, default: "" },
    answeredBy: { type: String, default: "" },
    answeredAt: Date,
    status: { type: String, enum: ["pending", "answered", "hidden"], default: "pending", index: true },
    isPublished: { type: Boolean, default: false },
    helpfulVotes: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
  },
  { timestamps: true }
);

questionSchema.index({ product: 1, status: 1 });
questionSchema.index({ user: 1, createdAt: -1 });

export default mongoose.model("ProductQuestion", questionSchema);
