import mongoose from "mongoose";

const currencyConfigurationSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: "Company", required: true, index: true },
    code: { type: String, required: true, uppercase: true, trim: true, index: true },
    name: { type: String, required: true, trim: true },
    symbol: { type: String, default: "", trim: true },
    isBase: { type: Boolean, default: false, index: true },
    exchangeRateToBase: { type: Number, default: 1, min: 0 },
    exchangeRateLastUpdated: Date,
    isActive: { type: Boolean, default: true, index: true },
  },
  { timestamps: true }
);

currencyConfigurationSchema.index({ company: 1, code: 1 }, { unique: true });

export default mongoose.model("CurrencyConfiguration", currencyConfigurationSchema);
