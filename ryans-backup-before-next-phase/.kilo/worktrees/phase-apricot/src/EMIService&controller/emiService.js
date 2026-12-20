import bankConfig from "../utils/emiConfig.js";
import AppError from "../utils/AppError.js";

const calc = (price, bank, months) => {
  const cfg = bankConfig.find((b) => b.bank.toLowerCase() === String(bank).toLowerCase());
  if (!cfg) throw new AppError("Bank not supported", 400);
  months = Number(months);
  if (!cfg.months.includes(months)) throw new AppError(`${cfg.bank} supports ${cfg.months.join(", ")} months`, 400);
  if (price < cfg.minAmount) throw new AppError(`Minimum EMI amount for ${cfg.bank} is ${cfg.minAmount}`, 400);

  const interest = Math.round((price * cfg.rate * (months / 12)) / 100);
  const fee = Math.round((price * cfg.processingFee) / 100);
  const totalPayable = price + interest + fee;
  return {
    bank: cfg.bank,
    months,
    interestRate: cfg.rate,
    interest,
    processingFee: fee,
    monthlyAmount: Math.ceil(totalPayable / months),
    totalPayable,
  };
};

export const calculate = ({ price, bank, months }) => calc(Number(price), bank, months);

// every available plan for a price (used on product page)
export const plansFor = (price) => {
  const out = [];
  for (const b of bankConfig) {
    if (price < b.minAmount) continue;
    out.push({ bank: b.bank, plans: b.months.map((m) => calc(price, b.bank, m)) });
  }
  return out;
};

export const banks = () => bankConfig;
