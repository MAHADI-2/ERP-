import crypto from "crypto";
import Product from "../model/Product.js";
import PCBuild from "../model/PCBuild.js";
import AppError from "../utils/AppError.js";
import { effectivePrice } from "../utils/pricing.js";
import * as cartService from "../CartService&controller/cartService.js";

const SLOTS = [
  "cpu",
  "motherboard",
  "ram",
  "ssd",
  "hdd",
  "case",
  "keyboard",
  "mouse",
  "monitor",
  "cooler",
  "gpu",
  "psu",
  "case-fan",
  "ups",
  "optical-drive",
  "other",
];

const loadParts = async (parts = {}) => {
  const ids = SLOTS.map((s) => parts[s]).filter(Boolean);
  const docs = await Product.find({ _id: { $in: ids }, isActive: true });
  const map = new Map(docs.map((d) => [String(d._id), d]));
  const out = {};
  for (const s of SLOTS) {
    if (!parts[s]) continue;
    const d = map.get(String(parts[s]));
    if (!d) throw new AppError(`${s}: product not found`, 404);
    if (d.componentType !== s) throw new AppError(`${d.name} is not a valid ${s}`, 400);
    out[s] = d;
  }
  return out;
};

// Compatibility engine - the "wow" feature: tells the customer what will/won't work together
export const check = async (partsInput) => {
  const p = await loadParts(partsInput);
  const issues = [], warnings = [];
  const c = (x) => (x && x.compat) || {};

  if (p.cpu && p.motherboard && c(p.cpu).socket && c(p.motherboard).socket && c(p.cpu).socket !== c(p.motherboard).socket)
    issues.push(`CPU socket ${c(p.cpu).socket} does not fit motherboard socket ${c(p.motherboard).socket}`);

  if (p.ram && p.motherboard && c(p.ram).ramType && c(p.motherboard).ramType && c(p.ram).ramType !== c(p.motherboard).ramType)
    issues.push(`${c(p.ram).ramType} RAM is not supported by a ${c(p.motherboard).ramType} motherboard`);

  if (p.case && p.motherboard && c(p.case).supportedFormFactors?.length && c(p.motherboard).formFactor &&
      !c(p.case).supportedFormFactors.includes(c(p.motherboard).formFactor))
    issues.push(`Case does not support ${c(p.motherboard).formFactor} motherboards`);

  if (p.case && p.gpu && c(p.case).maxGpuLengthMm && c(p.gpu).lengthMm && c(p.gpu).lengthMm > c(p.case).maxGpuLengthMm)
    issues.push(`GPU (${c(p.gpu).lengthMm}mm) is longer than the case limit (${c(p.case).maxGpuLengthMm}mm)`);

  if (p.cooler && p.cpu && c(p.cooler).supportedSockets?.length && c(p.cpu).socket && !c(p.cooler).supportedSockets.includes(c(p.cpu).socket))
    issues.push(`Cooler does not support socket ${c(p.cpu).socket}`);

  // power
  const draw = (c(p.cpu).tdp || 0) + (c(p.gpu).tdp || 0) + (p.cpu || p.gpu ? 100 : 0); // +100W for board, ram, drives, fans
  const recommendedPsu = Math.ceil((draw * 1.3) / 50) * 50;
  if (p.psu && c(p.psu).wattage) {
    if (c(p.psu).wattage < draw) issues.push(`PSU ${c(p.psu).wattage}W is below the estimated ${draw}W draw`);
    else if (c(p.psu).wattage < recommendedPsu) warnings.push(`PSU is OK but ${recommendedPsu}W is recommended for headroom`);
  }

  for (const s of ["cpu", "motherboard", "ram", "psu", "case"]) if (!p[s]) warnings.push(`No ${s} selected yet`);
  for (const [s, d] of Object.entries(p)) if (d.stock < 1) warnings.push(`${d.name} is out of stock`);

  const total = Object.values(p).reduce((sum, d) => sum + effectivePrice(d), 0);
  return {
    compatible: issues.length === 0,
    issues, warnings,
    estimatedWattage: draw, recommendedPsuWattage: recommendedPsu,
    totalPrice: total,
    parts: Object.fromEntries(Object.entries(p).map(([s, d]) => [s, { _id: d._id, name: d.name, image: d.images[0], price: effectivePrice(d), stock: d.stock }])),
  };
};

// suggest compatible options for a slot given what is already chosen (e.g. only matching RAM type)
export const options = async (slot, partsInput = {}) => {
  if (!SLOTS.includes(slot)) throw new AppError("Invalid slot", 400);
  const p = await loadParts(partsInput);
  const filter = { componentType: slot, isActive: true };
  if (slot === "motherboard" && p.cpu?.compat?.socket) filter["compat.socket"] = p.cpu.compat.socket;
  if (slot === "cpu" && p.motherboard?.compat?.socket) filter["compat.socket"] = p.motherboard.compat.socket;
  if (slot === "ram" && p.motherboard?.compat?.ramType) filter["compat.ramType"] = p.motherboard.compat.ramType;
  if (slot === "case" && p.motherboard?.compat?.formFactor) filter["compat.supportedFormFactors"] = p.motherboard.compat.formFactor;
  const rows = await Product.find(filter).populate("brand", "name").sort({ price: 1 }).limit(50);
  return rows.map((d) => ({ _id: d._id, name: d.name, brand: d.brand?.name, price: effectivePrice(d), stock: d.stock, image: d.images[0] }));
};

export const saveBuild = async (userId, { name, parts, isPublic }) => {
  const result = await check(parts);
  const build = await PCBuild.create({
    user: userId, name: name || "My PC Build", parts, isPublic: isPublic !== false,
    shareCode: crypto.randomBytes(4).toString("hex"),
  });
  return { build, check: result };
};

export const myBuilds = (userId) => PCBuild.find({ user: userId }).sort({ createdAt: -1 });

// public share link: anyone with the code can view the build (great for social/YouTube/Facebook sharing)
export const getShared = async (code) => {
  const build = await PCBuild.findOne({ shareCode: code, isPublic: true }).populate("user", "name");
  if (!build) throw new AppError("Build not found", 404);
  const parts = {};
  for (const s of SLOTS) if (build.parts[s]) parts[s] = build.parts[s];
  const checkResult = await check(parts);
  return { name: build.name, builder: build.user?.name, shareCode: code, ...checkResult };
};

export const addToCart = async (userId, id) => {
  const build = await PCBuild.findOne({ _id: id, user: userId });
  if (!build) throw new AppError("Build not found", 404);
  for (const s of SLOTS) if (build.parts[s]) await cartService.addItem(userId, { product: build.parts[s], qty: 1 });
  return cartService.getCart(userId);
};

export const deleteBuild = async (userId, id) => {
  if (!(await PCBuild.findOneAndDelete({ _id: id, user: userId }))) throw new AppError("Build not found", 404);
};
