import mongoose from "mongoose";

const supportTicketSchema = new mongoose.Schema(
  {
    ticketNumber: { type: String, required: true, unique: true, index: true },
    customer: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    customerName: String,
    customerEmail: String,
    customerPhone: String,
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", index: true },
    orderNumber: String,
    subject: { type: String, required: true, trim: true },
    description: { type: String, required: true, trim: true },
    category: { type: String, enum: ["return", "refund", "warranty", "delivery", "product", "billing", "general"], default: "general", index: true },
    priority: { type: String, enum: ["low", "medium", "high", "urgent"], default: "medium", index: true },
    status: {
      type: String,
      enum: ["open", "in-progress", "waiting-customer", "resolved", "closed", "reopened"],
      default: "open",
      index: true,
    },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    assignedToName: String,
    resolution: { type: String, trim: true },
    resolutionDate: Date,
    tags: [String],
    internalNotes: [{ note: String, addedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, addedAt: Date }],
    customerNotes: [{ note: String, addedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" }, addedAt: Date, isVisibleToCustomer: { type: Boolean, default: true } }],
    attachments: [String],
    firstResponseAt: Date,
    lastResponseAt: Date,
    // SLA tracking (minutes, from SystemSettings)
    slaResponseMinutes: { type: Number, min: 0 },
    slaResolutionMinutes: { type: Number, min: 0 },
    slaBreached: { type: Boolean, default: false, index: true },
    slaRespondedAt: Date,
    slaResolvedAt: Date,
  },
  { timestamps: true }
);

supportTicketSchema.index({ customer: 1, status: 1 });
supportTicketSchema.index({ assignedTo: 1, status: 1 });
supportTicketSchema.index({ assignedTo: 1, status: 1, updatedAt: 1 });
supportTicketSchema.index({ order: 1, status: 1, updatedAt: 1 });
supportTicketSchema.index({ category: 1, status: 1 });

export default mongoose.model("SupportTicket", supportTicketSchema);
