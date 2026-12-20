import mongoose from "mongoose";

const journalEntryLineSchema = new mongoose.Schema(
  {
    account: { type: mongoose.Schema.Types.ObjectId, ref: "ChartOfAccount", required: true },
    debit: { type: Number, default: 0, min: 0 },
    credit: { type: Number, default: 0, min: 0 },
    description: { type: String, default: "", trim: true },
    referenceType: { type: String, trim: true },
    referenceId: { type: mongoose.Schema.Types.ObjectId, index: true },
  },
  { _id: false }
);

const journalEntrySchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    entryNumber: { type: String, required: true, unique: true, index: true },
    entryDate: { type: Date, required: true, default: Date.now, index: true },
    description: { type: String, required: true, trim: true },
    lines: { type: [journalEntryLineSchema], required: true, validate: { validator: (v) => v && v.length >= 2 } },
    totalDebit: { type: Number, default: 0, min: 0 },
    totalCredit: { type: Number, default: 0, min: 0 },
    status: {
      type: String,
      enum: ["draft", "pending-approval", "approved", "posted", "reversed", "cancelled"],
      default: "draft",
      index: true,
    },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    approvedAt: Date,
    postedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    postedAt: Date,
    reversedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    reversedAt: Date,
    reversalReason: String,
    sourceType: { type: String, trim: true },
    sourceId: { type: mongoose.Schema.Types.ObjectId, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true }
);

journalEntrySchema.index({ company: 1, entryDate: -1 });
journalEntrySchema.index({ company: 1, status: 1 });
journalEntrySchema.index({ sourceType: 1, sourceId: 1 });

export default mongoose.model("JournalEntry", journalEntrySchema);
