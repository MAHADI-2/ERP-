import Campaign from "../model/Campaign.js";
import Coupon from "../model/Coupon.js";
import Order from "../model/Order.js";
import AppError from "../utils/AppError.js";
import { auditLog } from "../utils/auditLogger.js";
import {
  getActiveEmployeeAssignments,
  assertRegionalScope,
  getAssignedWarehouseIds,
} from "../utils/employeeRegionAccess.js";
import District from "../model/District.js";
import Upazila from "../model/Upazila.js";
import Warehouse from "../model/Warehouse.js";

const campaignRegionFields = ["divisions", "districts", "upazilas", "warehouses"];

const campaignAccessFilter = async (user) => {
  if (!user || user.role === "admin") return {};
  const assignments = await getActiveEmployeeAssignments(user);
  const scopes = [];
  for (const assignment of assignments) {
    if (assignment.division) {
      const districts = await District.find({ division: assignment.division }).distinct("_id");
      const upazilas = await Upazila.find({ district: { $in: districts } }).distinct("_id");
      const warehouses = await Warehouse.find({
        $or: [{ division: assignment.division }, { district: { $in: districts } }],
      }).distinct("_id");
      scopes.push(
        { divisions: assignment.division },
        { districts: { $in: districts } },
        { upazilas: { $in: upazilas } },
        { warehouses: { $in: warehouses } }
      );
    } else if (assignment.district) {
      const upazilas = await Upazila.find({ district: assignment.district }).distinct("_id");
      const warehouses = await Warehouse.find({
        $or: [{ district: assignment.district }, { upazila: { $in: upazilas } }],
      }).distinct("_id");
      scopes.push(
        { districts: assignment.district },
        { upazilas: { $in: upazilas } },
        { warehouses: { $in: warehouses } }
      );
    } else if (assignment.upazila) {
      const warehouses = await Warehouse.find({ upazila: assignment.upazila }).distinct("_id");
      scopes.push({ upazilas: assignment.upazila }, { warehouses: { $in: warehouses } });
    } else if (assignment.warehouse) {
      scopes.push({ warehouses: assignment.warehouse });
    }
  }
  return scopes.length ? { $or: scopes } : { _id: { $in: [] } };
};

const assertCampaignScope = async (campaign, actor) => {
  if (actor.role === "admin") return;
  const targets = [];
  for (const field of campaignRegionFields) {
    if (campaign[field] !== undefined && !Array.isArray(campaign[field])) {
      throw new AppError(`${field} must be an array`, 400);
    }
    for (const id of campaign[field] || []) targets.push([field.slice(0, -1), id]);
  }
  if (!targets.length) throw new AppError("Campaign must target an assigned region", 403);
  for (const [field, id] of targets) await assertRegionalScope(actor, { [field]: id });
};

const findAccessibleCampaign = async (id, actor) => {
  const campaign = await Campaign.findById(id);
  if (!campaign) throw new AppError("Campaign not found", 404);
  await assertCampaignScope(campaign, actor);
  return campaign;
};

export const listCampaigns = async (q = {}, user = null) => {
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.search) filter.name = { $regex: q.search, $options: "i" };
  if (user && user.role !== "admin") Object.assign(filter, await campaignAccessFilter(user));
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    Campaign.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit),
    Campaign.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createCampaign = async (body, actor, req = null) => {
  await assertCampaignScope(body, actor);
  const campaign = await Campaign.create({ ...body, createdBy: actor._id, createdByName: actor.name });
  try { await auditLog({ user: actor, action: "marketing.campaign.create", entity: "Campaign", entityId: campaign._id, changes: body, req }); } catch { /* ignore */ }
  return campaign;
};

export const updateCampaign = async (id, body, actor, req = null) => {
  const current = await findAccessibleCampaign(id, actor);
  await assertCampaignScope({ ...current.toObject(), ...body }, actor);
  const campaign = await Campaign.findByIdAndUpdate(id, body, { returnDocument: "after", runValidators: true });
  try { await auditLog({ user: actor, action: "marketing.campaign.update", entity: "Campaign", entityId: id, changes: body, req }); } catch { /* ignore */ }
  return campaign;
};

export const toggleCampaignStatus = async (id, actor, req = null) => {
  const campaign = await findAccessibleCampaign(id, actor);
  const next = campaign.status === "active" ? "paused" : "active";
  campaign.status = next;
  await campaign.save();
  try { await auditLog({ user: actor, action: "marketing.campaign.toggle", entity: "Campaign", entityId: id, changes: { status: next }, req }); } catch { /* ignore */ }
  return campaign;
};

export const deleteCampaign = async (id, actor, req = null) => {
  const existing = await findAccessibleCampaign(id, actor);
  const campaign = await Campaign.findByIdAndDelete(existing._id);
  try { await auditLog({ user: actor, action: "marketing.campaign.delete", entity: "Campaign", entityId: id, changes: { name: campaign.name }, req }); } catch { /* ignore */ }
  return campaign;
};

export const campaignAnalytics = async (id, actor) => {
  const campaign = await findAccessibleCampaign(id, actor);
  const coupons = await Coupon.find({ _id: { $in: campaign.coupons } });
  const couponIds = coupons.map((c) => c._id);
  const orderMatch = {
    couponCode: { $in: coupons.map((coupon) => coupon.code) },
    paymentStatus: { $in: ["paid", "collected"] },
    createdAt: { $gte: campaign.startDate, $lte: campaign.endDate },
  };
  if (actor.role !== "admin") {
    orderMatch.warehouse = { $in: await getAssignedWarehouseIds(actor) };
  }
  const [orders, costs] = await Promise.all([
    Order.aggregate([
    { $match: orderMatch },
    { $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: "$total" }, discounts: { $sum: "$discount" } } },
    ]),
    Order.aggregate([
      { $match: orderMatch },
      { $unwind: "$items" },
      {
        $group: {
          _id: null,
          cogs: {
            $sum: {
              $multiply: [
                { $convert: { input: "$items.purchaseCost", to: "double", onError: 0, onNull: 0 } },
                { $convert: { input: "$items.qty", to: "double", onError: 0, onNull: 0 } },
              ],
            },
          },
        },
      },
    ]),
  ]);
  const revenueGenerated = orders[0]?.revenue || 0;
  const costOfGoodsSold = costs[0]?.cogs || 0;
  const campaignSpend = Number(campaign.spent) || 0;
  const contributionBeforeMarketing = revenueGenerated - costOfGoodsSold;
  return {
    campaign,
    coupons: coupons.length,
    ordersGenerated: orders[0]?.orders || 0,
    revenueGenerated,
    discountsGiven: orders[0]?.discounts || 0,
    costOfGoodsSold,
    campaignSpend,
    contributionBeforeMarketing,
    returnOnInvestmentPercent: campaignSpend > 0
      ? Math.round(((contributionBeforeMarketing - campaignSpend) / campaignSpend) * 10000) / 100
      : null,
  };
};
