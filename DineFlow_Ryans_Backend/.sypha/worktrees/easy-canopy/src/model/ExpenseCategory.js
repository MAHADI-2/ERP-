import mongoose from "mongoose";

const expenseCategorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    code: { type: String, required: true, trim: true, uppercase: true },
    description: { type: String, trim: true },
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true, collection: "expenseCategories" }
);

expenseCategorySchema.index({ code: 1 }, { unique: true });

export default mongoose.model("ExpenseCategory", expenseCategorySchema);
