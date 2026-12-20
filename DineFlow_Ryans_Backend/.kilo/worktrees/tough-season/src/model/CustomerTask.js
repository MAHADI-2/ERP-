import mongoose from "mongoose";

const customerTaskSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    customerName: String,
    title: { type: String, required: true, trim: true },
    description: { type: String, default: "", trim: true },
    type: { type: String, enum: ["call", "visit", "email", "sms", "meeting", "follow-up"], default: "follow-up", index: true },
    priority: { type: String, enum: ["low", "medium", "high"], default: "medium", index: true },
    status: {
      type: String,
      enum: ["pending", "in-progress", "completed", "cancelled"],
      default: "pending",
      index: true,
    },
    dueDate: Date,
    completedAt: Date,
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    assignedToName: String,
    outcome: { type: String, trim: true },
    nextFollowUpDate: Date,
    relatedOrder: { type: mongoose.Schema.Types.ObjectId, ref: "Order", index: true },
    relatedOrderNumber: String,
    notes: [{ note: String, addedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, addedAt: Date }],
  },
  { timestamps: true }
);

customerTaskSchema.index({ customer: 1, status: 1 });
customerTaskSchema.index({ assignedTo: 1, status: 1 });
customerTaskSchema.index({ dueDate: 1 });

export default mongoose.model("CustomerTask", customerTaskSchema);
