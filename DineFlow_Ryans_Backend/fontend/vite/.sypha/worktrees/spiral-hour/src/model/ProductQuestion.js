import mongoose from "mongoose";

// Product page "QUESTION & ANSWER" tab (Ryans: name + question, answered by the shop)
const questionSchema = new mongoose.Schema(
  {
    product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true, index: true },
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    name: { type: String, required: true, trim: true, maxlength: 80 },
    question: { type: String, required: true, trim: true, maxlength: 500 },
    answer: { type: String, default: "" },
    answeredBy: { type: String, default: "" },
    answeredAt: Date,
    // only answered questions are shown publicly
    isPublished: { type: Boolean, default: false },
  },
  { timestamps: true }
);

export default mongoose.model("ProductQuestion", questionSchema);
