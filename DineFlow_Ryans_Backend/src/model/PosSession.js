import mongoose from "mongoose";

const countSchema = new mongoose.Schema({
  denomination: { type: Number, required: true, min: 0 },
  quantity: { type: Number, required: true, min: 0 },
}, { _id: false });

const posSessionSchema = new mongoose.Schema({
  company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
  branch: { type: mongoose.Schema.Types.ObjectId, ref: "Branch", index: true },
  warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true, index: true },
  registerId: { type: String, required: true, trim: true },
  cashier: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
  status: { type: String, enum: ["open", "closed"], default: "open", index: true },
  openingFloat: { type: Number, required: true, min: 0 },
  closingExpected: Number,
  closingActual: Number,
  closingDifference: Number,
  closingCounts: [countSchema],
  openingAt: { type: Date, default: Date.now },
  closedAt: Date,
  closedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
  reconciliationNote: String,
  idempotencyKey: { type: String, unique: true, sparse: true },
}, { timestamps: true });

posSessionSchema.index({ company: 1, registerId: 1, status: 1 });

export default mongoose.model("PosSession", posSessionSchema);
