import mongoose from "mongoose";

const purchaseApprovalDelegateSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, unique: true, index: true },
    delegates: [{ type: mongoose.Schema.Types.ObjectId, ref: "User" }],
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
  },
  { timestamps: true }
);

export default mongoose.model("PurchaseApprovalDelegate", purchaseApprovalDelegateSchema);
