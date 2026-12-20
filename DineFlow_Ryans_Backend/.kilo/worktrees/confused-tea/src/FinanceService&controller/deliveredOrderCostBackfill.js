import Order from "../model/Order.js";
import Product from "../model/Product.js";
import ProductVariant from "../model/ProductVariant.js";

const BATCH_SIZE = 250;
const DELIVERED_WITH_MISSING_COST = {
  orderStatus: "delivered",
  $or: [
    { "items.purchaseCost": { $lte: 0 } },
    { "items.purchaseCost": { $exists: false } },
  ],
};

const isMissingCost = (value) => value === null || value === undefined || Number(value) <= 0;

export const backfillDeliveredOrderCosts = async ({ apply = false, orderId = null } = {}) => {
  const result = {
    dryRun: !apply,
    ordersScanned: 0,
    itemsMissingCost: 0,
    itemsEligible: 0,
    itemsBackfilled: 0,
    itemsWithoutCurrentCost: 0,
  };

  let lastId = null;
  while (true) {
    const filter = { ...DELIVERED_WITH_MISSING_COST };
    if (lastId) filter._id = { $gt: lastId };
    else if (orderId) filter._id = orderId;
    const orders = await Order.find(filter)
      .sort({ _id: 1 })
      .limit(BATCH_SIZE)
      .select("items")
      .lean();
    if (!orders.length) break;
    result.ordersScanned += orders.length;
    lastId = orders[orders.length - 1]._id;

    const productIds = [...new Set(
      orders.flatMap((order) => order.items
        .filter((item) => isMissingCost(item.purchaseCost) && item.product)
        .map((item) => String(item.product)))
    )];
    const variantIds = [...new Set(
      orders.flatMap((order) => order.items
        .filter((item) => isMissingCost(item.purchaseCost) && item.product && item.productVariant)
        .map((item) => String(item.productVariant)))
    )];
    const [products, variants] = await Promise.all([
      productIds.length ? Product.find({ _id: { $in: productIds } }).select("purchaseCost").lean() : [],
      variantIds.length ? ProductVariant.find({ _id: { $in: variantIds } }).select("product purchaseCost").lean() : [],
    ]);
    const productsById = new Map(products.map((product) => [String(product._id), product]));
    const variantsById = new Map(variants.map((variant) => [String(variant._id), variant]));

    for (const order of orders) {
      for (let index = 0; index < order.items.length; index += 1) {
        const item = order.items[index];
        if (!isMissingCost(item.purchaseCost)) continue;
        result.itemsMissingCost += 1;

        const product = productsById.get(String(item.product));
        const variant = item.productVariant
          ? variantsById.get(String(item.productVariant))
          : null;
        const variantCost = variant && String(variant.product) === String(item.product)
          ? Number(variant.purchaseCost)
          : 0;
        const currentCost = variantCost > 0 ? variantCost : Number(product?.purchaseCost);
        if (!Number.isFinite(currentCost) || currentCost <= 0) {
          result.itemsWithoutCurrentCost += 1;
          continue;
        }

        result.itemsEligible += 1;
        if (!apply) continue;

        const costPath = `items.${index}.purchaseCost`;
        const update = await Order.updateOne(
          {
            _id: order._id,
            orderStatus: "delivered",
            [`items.${index}.product`]: item.product,
            $or: [
              { [costPath]: { $exists: false } },
              { [costPath]: { $lte: 0 } },
            ],
          },
          {
            $set: {
              [costPath]: currentCost,
              [`items.${index}.costEstimated`]: true,
            },
          }
        );
        if (update.modifiedCount > 0) result.itemsBackfilled += 1;
      }
    }
  }

  return result;
};
