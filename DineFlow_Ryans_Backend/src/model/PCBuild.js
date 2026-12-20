import mongoose from "mongoose";

const ref = { type: mongoose.Schema.Types.ObjectId, ref: "Product" };

const pcBuildSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    name: { type: String, default: "My PC Build" },
    parts: {
      cpu: ref,
      motherboard: ref,
      ram: ref,
      ssd: ref,
      hdd: ref,
      case: ref,
      keyboard: ref,
      mouse: ref,
      monitor: ref,
      cooler: ref,
      gpu: ref,
      psu: ref,
      "case-fan": ref,
      ups: ref,
      "optical-drive": ref,
      other: ref,
    },
    shareCode: { type: String, unique: true, index: true },
    isPublic: { type: Boolean, default: true },
  },
  { timestamps: true }
);

export default mongoose.model("PCBuild", pcBuildSchema);
