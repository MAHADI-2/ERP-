import mongoose from "mongoose";

const journalEntryLineSchema = new mongoose.Schema(
  {
    account: { type: mongoose.Schema.Types.ObjectId, ref: "ChartOfAccount", required: true },
    debit: { type: Number, default: 0, min: 0, set: (value) => Math.round(Number(value) * 100) / 100 },
    credit: { type: Number, default: 0, min: 0, set: (value) => Math.round(Number(value) * 100) / 100 },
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
    currency: { type: String, default: "BDT", uppercase: true, trim: true, required: true },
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
    sourceEvent: { type: String, trim: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    createdByName: String,
  },
  { timestamps: true }
);

journalEntrySchema.index({ company: 1, entryDate: -1 });
journalEntrySchema.index({ company: 1, status: 1 });
journalEntrySchema.index({ sourceType: 1, sourceId: 1 });
journalEntrySchema.index(
  { company: 1, sourceType: 1, sourceId: 1, sourceEvent: 1 },
  { unique: true, partialFilterExpression: { sourceEvent: { $type: "string" } } }
);

journalEntrySchema.pre("validate", function () {
  const lines = this.lines || [];
  let debitCents = 0;
  let creditCents = 0;
  for (const line of lines) {
    const debit = Math.round(Number(line.debit || 0) * 100);
    const credit = Math.round(Number(line.credit || 0) * 100);
    if (!Number.isSafeInteger(debit) || !Number.isSafeInteger(credit) || (debit > 0) === (credit > 0)) {
      this.invalidate("lines", "Each journal line must have exactly one positive debit or credit amount");
      return;
    }
    debitCents += debit;
    creditCents += credit;
  }
  this.totalDebit = debitCents / 100;
  this.totalCredit = creditCents / 100;
  if (debitCents !== creditCents) this.invalidate("lines", "Journal entry debits and credits must balance to the cent");
});

export default mongoose.model("JournalEntry", journalEntrySchema);
