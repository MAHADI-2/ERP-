import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    title: { type: String, required: true, trim: true },
    message: { type: String, required: true, trim: true },
    type: { type: String, enum: ["info", "success", "warning", "error", "order", "stock", "directive"], default: "info" },
    relatedId: { type: mongoose.Schema.Types.ObjectId, index: true },
    relatedModel: { type: String, enum: ["Order", "Directive", "Inventory", "StockMovement", "EmployeeTask", "LeaveRequest", "PayrollAdvance", "SupportTicket", null], default: null },
    isRead: { type: Boolean, default: false, index: true },
    readAt: Date,
    url: String,
  },
  { timestamps: true }
);

notificationSchema.index({ user: 1, isRead: 1, createdAt: -1 });

export default mongoose.model("Notification", notificationSchema);
