import mongoose from "mongoose";

const pickingInstructionSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", index: true },
    order: { type: mongoose.Schema.Types.ObjectId, ref: "Order", required: true, index: true },
    orderNumber: String,
    warehouse: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true, index: true },
    warehouseName: String,
    status: {
      type: String,
      enum: ["pending", "picking", "picked", "verified", "packed", "completed", "cancelled"],
      default: "pending",
      index: true,
    },
    assignedTo: { type: mongoose.Schema.Types.ObjectId, ref: "User", index: true },
    assignedToName: String,
    pickedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    pickedByName: String,
    pickedAt: Date,
    verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    verifiedByName: String,
    verifiedAt: Date,
    packedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User" },
    packedByName: String,
    packedAt: Date,
    items: [
      {
        product: { type: mongoose.Schema.Types.ObjectId, ref: "Product", required: true },
        productVariant: { type: mongoose.Schema.Types.ObjectId, ref: "ProductVariant" },
        name: String,
        sku: String,
        location: { type: String, trim: true },
        quantityOrdered: { type: Number, required: true, min: 1 },
        quantityPicked: { type: Number, default: 0, min: 0 },
        quantityPacked: { type: Number, default: 0, min: 0 },
        status: { type: String, enum: ["pending", "picked", "packed", "shortage"], default: "pending" },
        shortageQuantity: { type: Number, default: 0, min: 0 },
        shortageReason: String,
      },
    ],
    packageInfo: {
      packageType: String,
      packageWeight: Number,
      packageDimensions: { length: Number, width: Number, height: Number, unit: String },
      trackingNumber: String,
      packedAt: Date,
    },
    notes: String,
  },
  { timestamps: true }
);

pickingInstructionSchema.index({ company: 1, order: 1 }, { unique: true });
pickingInstructionSchema.index({ warehouse: 1, status: 1 });
pickingInstructionSchema.index({ assignedTo: 1, status: 1 });

export default mongoose.model("PickingInstruction", pickingInstructionSchema);
