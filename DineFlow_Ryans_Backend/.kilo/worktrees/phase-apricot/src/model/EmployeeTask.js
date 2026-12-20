import mongoose from "mongoose";

const taskHistorySchema = new mongoose.Schema(
  {
    status: { type: String, required: true },
    note: String,
    actor: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    actorName: String,
    at: { type: Date, default: Date.now },
  },
  { _id: false }
);

const employeeTaskSchema = new mongoose.Schema(
  {
    taskNumber: { type: String, unique: true, index: true },
    title: { type: String, required: true, trim: true },
    description: { type: String, trim: "" },
    taskType: {
      type: String,
      enum: [
        "purchase-request-review",
        "purchase-order-approval",
        "grn-receiving",
        "grn-quality-inspection",
        "stock-adjustment-approval",
        "stock-transfer-approval",
        "order-picking",
        "order-packing",
        "shipment-assignment",
        "cod-settlement-reconciliation",
        "refund-approval",
        "refund-execution",
        "return-inspection",
        "return-resolution",
        "supplier-invoice-matching",
        "supplier-payment",
        "expense-approval",
        "campaign-approval",
        "support-ticket-assignment",
        "delivery-exception",
        "manual",
        "other",
      ],
      required: true,
      index: true,
    },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    assignedToName: String,
    assignedToRole: { type: String, index: true },
    assignedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    assignedByName: String,
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    branch: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", index: true },
    warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", index: true },
    region: { type: mongoose.Schema.Types.ObjectId, ref: "Division", index: true },
    priority: {
      type: String,
      enum: ["low", "medium", "high", "urgent"],
      default: "medium",
      index: true,
    },
    status: {
      type: String,
      enum: ["pending", "assigned", "in-progress", "completed", "rejected", "cancelled", "escalated"],
      default: "pending",
      index: true,
    },
    dueDate: { type: Date, index: true },
    completedAt: Date,
    completedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    completedByName: String,
    rejectionReason: String,
    // Related entity this task acts upon
    relatedEntity: { type: String, trim: true, index: true }, // e.g. "PurchaseOrder", "GRN", "Refund"
    relatedEntityId: { type: mongoose.Schema.Types.ObjectId, index: true },
    relatedEntityNumber: { type: String, trim: true },
    // Next action required
    nextAction: { type: String, trim: true },
    // Approval requirement
    requiresApproval: { type: Boolean, default: false },
    approvalThreshold: { type: Number, default: 0 },
    // Idempotency: prevent duplicate task creation for the same entity/step
    idempotencyKey: { type: String, unique: true, sparse: true, index: true },
    // Notification tracking
    notificationSent: { type: Boolean, default: false },
    notificationSentAt: Date,
    history: [taskHistorySchema],
    notes: { type: String, trim: true },
  },
  { timestamps: true }
);

employeeTaskSchema.index({ assignedTo: 1, status: 1, createdAt: -1 });
employeeTaskSchema.index({ company: 1, status: 1, createdAt: -1 });
employeeTaskSchema.index({ warehouse: 1, status: 1, createdAt: -1 });
employeeTaskSchema.index({ taskType: 1, status: 1 });
employeeTaskSchema.index({ relatedEntity: 1, relatedEntityId: 1 });

export default mongoose.model("EmployeeTask", employeeTaskSchema);
