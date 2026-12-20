import crypto from "crypto";
import Warranty from "../model/Warranty.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";

const code = () => "WR-" + crypto.randomBytes(4).toString("hex").toUpperCase();
const addMonths = (d, m) => { const x = new Date(d); x.setMonth(x.getMonth() + m); return x; };

const status = (w) => (w.expiresAt < new Date() ? "expired" : "active");
const shape = (w) => {
  const o = w.toObject ? w.toObject() : w;
  o.warrantyStatus = status(w);
  o.daysLeft = Math.max(Math.ceil((new Date(w.expiresAt) - Date.now()) / 86400000), 0);
  return o;
};

// auto-called when an order is delivered: one warranty record per unit
export const createForOrder = async (order) => {
  const docs = [];
  const now = new Date();
  for (const it of order.items) {
    if (!it.warrantyMonths) continue;
    for (let i = 0; i < it.qty; i++) {
      docs.push({
        warrantyCode: code(), user: order.user, order: order._id, product: it.product, productName: it.name,
        startsAt: now, expiresAt: addMonths(now, it.warrantyMonths),
        warrantyMonths: it.warrantyMonths,
        conditions: "Manufacturing defects only. Does not cover physical damage, liquid damage, or unauthorized repairs.",
      });
    }
  }
  if (docs.length) await Warranty.insertMany(docs);
};

export const myWarranties = async (userId) => (await Warranty.find({ user: userId }).sort({ expiresAt: 1 })).map(shape);

// PUBLIC: check by warranty code or serial number (no login needed - handy at the shop counter)
export const check = async (value) => {
  const w = await Warranty.findOne({ $or: [{ warrantyCode: value.toUpperCase() }, { serialNumber: value }] }).select(
    "warrantyCode serialNumber productName startsAt expiresAt claims warrantyMonths conditions"
  );
  if (!w) throw new AppError("No warranty found for this code/serial", 404);
  return shape(w);
};

export const submitClaim = async (userId, id, { issue, description, images }) => {
  if (!issue) throw new AppError("Describe the issue", 400);
  const w = await Warranty.findOne({ _id: id, user: userId });
  if (!w) throw new AppError("Warranty not found", 404);
  if (w.expiresAt < new Date()) throw new AppError("Warranty expired", 400);
  w.claims.push({
    issue,
    description: String(description || "").trim(),
    images: Array.isArray(images) ? images : [],
    status: "submitted",
  });
  await w.save();
  return shape(w);
};

// ---- admin ----
export const listAll = async (q = {}) => {
  const filter = {};
  if (q.search) filter.$or = [{ warrantyCode: q.search.toUpperCase() }, { serialNumber: q.search }];
  if (q.hasClaims === "true") filter["claims.0"] = { $exists: true };
  if (q.claimStatus) filter["claims.status"] = q.claimStatus;
  return (await Warranty.find(filter).sort({ createdAt: -1 }).limit(200).populate("user", "name email phone")).map(shape);
};

export const setSerial = async (id, serialNumber) => {
  const w = await Warranty.findByIdAndUpdate(id, { serialNumber }, { returnDocument: "after" });
  if (!w) throw new AppError("Warranty not found", 404);
  return shape(w);
};

export const updateClaim = async (warrantyId, claimId, { status: st, adminNote, resolution, replacementProduct, replacementShipment, resolvedBy, resolvedByName }, req = null) => {
  const w = await Warranty.findById(warrantyId);
  if (!w) throw new AppError("Warranty not found", 404);
  const c = w.claims.id(claimId);
  if (!c) throw new AppError("Claim not found", 404);

  const validTransitions = {
    submitted: ["under-review", "rejected"],
    "under-review": ["received", "rejected"],
    received: ["in-repair", "replaced", "repaired", "rejected"],
    "in-repair": ["repaired", "rejected"],
    replaced: ["resolved"],
    repaired: ["resolved"],
    rejected: ["resolved"],
  };
  if (st) {
    const validNext = validTransitions[c.status];
    if (!validNext || !validNext.includes(st)) {
      throw new AppError(`Cannot change claim from ${c.status} to ${st}`, 409);
    }
    c.status = st;
  }
  if (adminNote !== undefined) c.adminNote = adminNote;
  if (resolution) c.resolution = resolution;
  if (replacementProduct) c.replacementProduct = replacementProduct;
  if (replacementShipment) c.replacementShipment = replacementShipment;
  if (st === "resolved") {
    c.resolvedAt = new Date();
    c.resolvedBy = resolvedBy;
    c.resolvedByName = resolvedByName;
  }
  c.updatedAt = new Date();
  await w.save();

  try {
    await auditLog({
      user: resolvedBy ? { _id: resolvedBy, name: resolvedByName, role: "admin" } : undefined,
      action: "warranty.claim.update",
      entity: "Warranty",
      entityId: w._id,
      changes: { claimId, status: c.status, resolution },
    });
  } catch (e) {
    /* audit log failure is non-fatal */
  }

  return shape(w);
};

export const getWarrantyAnalytics = async () => {
  const total = await Warranty.countDocuments();
  const active = await Warranty.countDocuments({ expiresAt: { $gte: new Date() } });
  const expired = await Warranty.countDocuments({ expiresAt: { $lt: new Date() } });
  const withClaims = await Warranty.countDocuments({ "claims.0": { $exists: true } });
  const claimStatuses = await Warranty.aggregate([
    { $unwind: "$claims" },
    { $group: { _id: "$claims.status", count: { $sum: 1 } } },
  ]);
  return { total, active, expired, withClaims, claimStatuses };
};
