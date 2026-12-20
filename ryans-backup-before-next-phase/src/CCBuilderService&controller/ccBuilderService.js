import crypto from "crypto";
import Product from "../model/Product.js";
import CCBuild from "../model/CCBuild.js";
import AppError from "../utils/AppError.js";
import { effectivePrice } from "../utils/pricing.js";
import * as cartService from "../CartService&controller/cartService.js";

// Slots exactly as on the Ryans CC Camera System Builder page.
// `types` = fixed dropdown choices inside the slot (only the ones seen on Ryans); empty = taken from product data.
// `multi` = more than one product can be added to the slot.
export const SLOTS = [
  { key: "camera", label: "Camera", multi: true, types: [] },
  { key: "recorder", label: "Video Recorder", multi: false, types: [] },
  { key: "storage", label: "Storage", multi: false, types: [] },
  { key: "power", label: "Power Source", multi: false, types: [] },
  { key: "connector", label: "Connector", multi: true, types: ["video-baluns", "rj45", "bnc"] },
  { key: "cable", label: "Cable", multi: true, types: [] },
  { key: "display", label: "Display", multi: false, types: [] },
  { key: "keyboard", label: "Keyboard", multi: false, types: ["keyboard", "mouse", "combo"] },
  { key: "router", label: "Router", multi: false, types: [] },
  { key: "other", label: "Select Other Component", multi: true, types: [] },
];
const SLOT_KEYS = SLOTS.map((s) => s.key);
const slotDef = (k) => SLOTS.find((s) => s.key === k);

// items: [{ slot: "camera", product: "<id>", qty: 2 }, ...]
const loadItems = async (items = []) => {
  if (!Array.isArray(items)) throw new AppError("items must be an array", 400);
  const ids = items.map((i) => i.product).filter(Boolean);
  const docs = await Product.find({ _id: { $in: ids }, isActive: true });
  const map = new Map(docs.map((d) => [String(d._id), d]));
  const seen = new Map();
  const out = [];
  for (const it of items) {
    if (!SLOT_KEYS.includes(it.slot)) throw new AppError(`Invalid slot: ${it.slot}`, 400);
    const d = map.get(String(it.product));
    if (!d) throw new AppError(`${it.slot}: product not found`, 404);
    // "other" can be any product; every other slot must hold a product made for that slot
    if (it.slot !== "other" && d.ccSlot !== it.slot) throw new AppError(`${d.name} cannot be used as ${slotDef(it.slot).label}`, 400);
    const qty = Math.max(parseInt(it.qty) || 1, 1);
    if (!slotDef(it.slot).multi) {
      if (seen.has(it.slot)) throw new AppError(`Only one product allowed for ${slotDef(it.slot).label}`, 400);
      seen.set(it.slot, true);
    }
    out.push({ slot: it.slot, product: d, qty });
  }
  return out;
};

export const slots = async () => {
  // dropdown choices that come from data (e.g. which recorder types exist)
  const rows = await Product.aggregate([
    { $match: { isActive: true, ccSlot: { $ne: null }, ccType: { $ne: "" } } },
    { $group: { _id: { slot: "$ccSlot", type: "$ccType" } } },
  ]);
  const fromData = {};
  for (const r of rows) (fromData[r._id.slot] ||= []).push(r._id.type);
  return SLOTS.map((s) => ({ ...s, types: [...new Set([...s.types, ...(fromData[s.key] || [])])].sort() }));
};

export const check = async (itemsInput) => {
  const items = await loadItems(itemsInput);
  const warnings = [];
  const has = (k) => items.some((i) => i.slot === k);
  const qtyOf = (k) => items.filter((i) => i.slot === k).reduce((n, i) => n + i.qty, 0);

  if (!has("camera")) warnings.push("No camera selected yet");
  if (!has("recorder")) warnings.push("No video recorder selected yet");
  if (has("camera") && has("recorder") && !has("storage")) warnings.push("Add storage (HDD) to record video");
  if (has("camera") && !has("power")) warnings.push("No power source selected yet");
  if (qtyOf("camera") > 0 && !has("cable") && !has("connector")) warnings.push("Cable / connectors are not selected yet");
  for (const i of items) if (i.product.stock < i.qty) warnings.push(`${i.product.name}: only ${i.product.stock} in stock`);

  const lines = items.map((i) => ({
    slot: i.slot,
    qty: i.qty,
    _id: i.product._id,
    name: i.product.name,
    image: i.product.images?.[0],
    ccType: i.product.ccType,
    unitPrice: effectivePrice(i.product),
    price: effectivePrice(i.product) * i.qty,
    stock: i.product.stock,
  }));
  return { items: lines, cameraCount: qtyOf("camera"), totalPrice: lines.reduce((s, l) => s + l.price, 0), warnings };
};

// products for one slot; ?type= picks the dropdown choice (e.g. connector -> bnc); ?q= search
export const options = async (slot, { type, q, brand } = {}) => {
  if (!SLOT_KEYS.includes(slot)) throw new AppError("Invalid slot", 400);
  const filter = { isActive: true };
  if (slot !== "other") filter.ccSlot = slot;
  if (type) filter.ccType = String(type).toLowerCase();
  if (brand) filter.brand = brand;
  if (q) filter.name = { $regex: String(q).replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" };
  const rows = await Product.find(filter).populate("brand", "name").sort({ price: 1 }).limit(50);
  return rows.map((d) => ({ _id: d._id, name: d.name, brand: d.brand?.name, ccType: d.ccType, price: effectivePrice(d), stock: d.stock, image: d.images?.[0] }));
};

export const saveBuild = async (userId, { name, items, isPublic }) => {
  const result = await check(items);
  const build = await CCBuild.create({
    user: userId,
    name: name || "My CC Camera System",
    items: items.map((i) => ({ slot: i.slot, product: i.product, qty: Math.max(parseInt(i.qty) || 1, 1) })),
    isPublic: isPublic !== false,
    shareCode: crypto.randomBytes(4).toString("hex"),
  });
  return { build, check: result };
};

export const myBuilds = (userId) => CCBuild.find({ user: userId }).sort({ createdAt: -1 });

export const getShared = async (code) => {
  const build = await CCBuild.findOne({ shareCode: code, isPublic: true }).populate("user", "name");
  if (!build) throw new AppError("Build not found", 404);
  const result = await check(build.items.map((i) => ({ slot: i.slot, product: i.product, qty: i.qty })));
  return { name: build.name, builder: build.user?.name, shareCode: code, ...result };
};

export const addToCart = async (userId, id) => {
  const build = await CCBuild.findOne({ _id: id, user: userId });
  if (!build) throw new AppError("Build not found", 404);
  for (const i of build.items) await cartService.addItem(userId, { product: i.product, qty: i.qty });
  return cartService.getCart(userId);
};

export const deleteBuild = async (userId, id) => {
  if (!(await CCBuild.findOneAndDelete({ _id: id, user: userId }))) throw new AppError("Build not found", 404);
};
