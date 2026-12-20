import { getSettingValue } from "./systemSettings.js";
import AppError from "./AppError.js";

const LIMITS = {
  maxQuantity: ["purchase.validation.MAX_QUANTITY", 100000],
  maxUnitCost: ["purchase.validation.MAX_UNIT_COST", 1000000000],
  maxTotal: ["purchase.validation.MAX_TOTAL", 1000000000],
};

export const getPurchaseValidationLimits = async (companyId) => {
  const entries = await Promise.all(
    Object.entries(LIMITS).map(async ([name, [key, fallback]]) => [
      name,
      Number(await getSettingValue(companyId, key, fallback)),
    ]),
  );
  const limits = Object.fromEntries(entries);
  if (Object.values(limits).some((value) => !Number.isFinite(value) || value <= 0)) {
    throw new AppError("Purchase validation limits must be positive finite numbers", 500);
  }
  return limits;
};

const parseNumericValue = (value, label) => {
  const isNumericString = typeof value === "string" && /^\d+(?:\.\d+)?$/.test(value.trim());
  if ((typeof value !== "number" && !isNumericString) || !Number.isFinite(Number(value))) {
    throw new AppError(`${label} must be a numeric value`, 400);
  }
  return Number(value);
};

export const validatePurchaseAmounts = async (
  items,
  { companyId, quantityField, unitCostField },
) => {
  if (!Array.isArray(items) || items.length === 0) {
    throw new AppError("At least one item is required", 400);
  }
  const limits = await getPurchaseValidationLimits(companyId);
  let total = 0;
  for (const [index, item] of items.entries()) {
    const quantity = parseNumericValue(item?.[quantityField], `Item ${index + 1} quantity`);
    const unitCost = parseNumericValue(item?.[unitCostField], `Item ${index + 1} unit cost`);
    if (!Number.isSafeInteger(quantity) || quantity <= 0 || quantity > limits.maxQuantity) {
      throw new AppError(`Item ${index + 1} quantity must be a positive whole number no greater than ${limits.maxQuantity}`, 400);
    }
    if (unitCost <= 0 || unitCost > limits.maxUnitCost) {
      throw new AppError(`Item ${index + 1} unit cost must be greater than zero and no greater than ${limits.maxUnitCost}`, 400);
    }
    total += quantity * unitCost;
    if (!Number.isFinite(total) || total > limits.maxTotal) {
      throw new AppError(`Purchase total must not exceed ${limits.maxTotal}`, 400);
    }
  }
  return { limits, total };
};

export const validatePurchaseTotal = async (value, companyId) => {
  const total = parseNumericValue(value, "Purchase total");
  const { maxTotal } = await getPurchaseValidationLimits(companyId);
  if (total <= 0 || total > maxTotal) {
    throw new AppError(`Purchase total must be greater than zero and no greater than ${maxTotal}`, 400);
  }
  return total;
};

export const parseNonnegativePurchaseValue = (value, label) => {
  const amount = parseNumericValue(value, label);
  if (amount < 0) throw new AppError(`${label} must be a non-negative numeric value`, 400);
  return amount;
};
