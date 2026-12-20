import Alert from "../model/Alert.js";
import Product from "../model/Product.js";
import AppError from "../utils/AppError.js";
import { sendMail } from "../utils/mailer.js";
import { effectivePrice } from "../utils/pricing.js";

export const subscribe = async (userId, { product, type, targetPrice }) => {
  const p = await Product.findById(product);
  if (!p) throw new AppError("Product not found", 404);
  if (!["price", "stock"].includes(type)) throw new AppError("type must be price or stock", 400);
  if (type === "price" && !(Number(targetPrice) > 0)) throw new AppError("targetPrice is required", 400);
  if (type === "stock" && p.stock > 0) throw new AppError("Product is already in stock", 400);

  return Alert.findOneAndUpdate(
    { user: userId, product, type },
    { targetPrice: type === "price" ? Number(targetPrice) : undefined, notified: false, notifiedAt: null },
    { upsert: true, returnDocument: "after", setDefaultsOnInsert: true }
  );
};

export const myAlerts = (userId) =>
  Alert.find({ user: userId }).populate("product", "name slug images price discountPrice stock").sort({ createdAt: -1 });

export const remove = async (userId, id) => {
  const a = await Alert.findOneAndDelete({ _id: id, user: userId });
  if (!a) throw new AppError("Alert not found", 404);
};

const notify = async (alerts, subject, text) => {
  for (const a of alerts) {
    if (a.user?.email) await sendMail({ to: a.user.email, subject, text });
    a.notified = true;
    a.notifiedAt = new Date();
    await a.save();
  }
};

// called by productService after price change
export const triggerPriceAlerts = async (product) => {
  const price = effectivePrice(product);
  const alerts = await Alert.find({ product: product._id, type: "price", notified: false, targetPrice: { $gte: price } }).populate("user", "email");
  await notify(alerts, `Price drop: ${product.name}`, `${product.name} is now BDT ${price}. Grab it before it changes!`);
};

// called by productService when stock goes 0 -> >0
export const triggerStockAlerts = async (product) => {
  const alerts = await Alert.find({ product: product._id, type: "stock", notified: false }).populate("user", "email");
  await notify(alerts, `Back in stock: ${product.name}`, `${product.name} is available again.`);
};
