import Directive from "../model/Directive.js";
import Notification from "../model/Notification.js";
import User from "../model/User.js";
import { auditLog } from "../utils/auditLogger.js";
import { assertRegionalScope, getActiveEmployeeAssignments } from "../utils/employeeRegionAccess.js";
import AppError from "../utils/AppError.js";

export const listDirectives = async (q = {}, user = null) => {
  const filter = {};
  if (q.type) filter.type = q.type;
  if (q.status) filter.status = q.status;
  // A user sees direct, role, assigned-region, and broadcast directives.
  const or = [{ receiver: null }];
  if (user) {
    or.push({ receiver: user._id });
    if (user.role) or.push({ receiverRole: user.role });
    if (user.isEmployee() && user.role !== "admin") {
      const assignments = await getActiveEmployeeAssignments(user);
      for (const assignment of assignments) {
        const scope = {};
        for (const field of ["division", "district", "upazila", "warehouse"]) {
          if (assignment[field]) scope[field] = assignment[field];
        }
        or.push(scope);
      }
    }
  }
  filter.$or = or;
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(parseInt(q.limit) || 20, 100);
  const [items, total] = await Promise.all([
    Directive.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit)
      .populate("sender", "name role employeeId")
      .populate("receiver", "name role employeeId"),
    Directive.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const createDirective = async (body, sender, req = null) => {
  if (sender.role !== "admin") {
    const region = {};
    for (const field of ["division", "district", "upazila", "warehouse"]) {
      if (body[field]) region[field] = body[field];
    }
    if (!Object.keys(region).length) throw new AppError("Employees may only issue region-scoped directives", 403);
    await assertRegionalScope(sender, region);
  }
  const directive = await Directive.create({ ...body, sender: sender._id, senderName: sender.name });
  try { await auditLog({ user: sender, action: "directive.create", entity: "Directive", entityId: directive._id, changes: body, req }); } catch { /* ignore */ }
  // notify receivers
  await notifyDirective(directive);
  return directive;
};

export const markDirectiveRead = async (id, user) => {
  const visibility = [{ receiver: null }, { receiver: user._id }, { receiverRole: user.role }];
  if (user.isEmployee() && user.role !== "admin") {
    const assignments = await getActiveEmployeeAssignments(user);
    for (const assignment of assignments) {
      const scope = {};
      for (const field of ["division", "district", "upazila", "warehouse"]) {
        if (assignment[field]) scope[field] = assignment[field];
      }
      visibility.push(scope);
    }
  }
  const directive = await Directive.findOne({ _id: id, $or: visibility });
  if (!directive) throw new AppError("Directive not found", 404);
  if (!directive.readBy.includes(user._id)) {
    directive.readBy.push(user._id);
    if (directive.readAt instanceof Map) directive.readAt.set(String(user._id), new Date());
    await directive.save();
  }
  return directive;
};

export const deleteDirective = async (id, actor, req = null) => {
  const directive = await Directive.findByIdAndDelete(id);
  if (!directive) throw new Error("Directive not found");
  try { await auditLog({ user: actor, action: "directive.delete", entity: "Directive", entityId: id, changes: { title: directive.title }, req }); } catch { /* ignore */ }
  return directive;
};

const notifyDirective = async (directive) => {
  try {
    const query = { _id: { $ne: directive.sender } };
    const or = [];
    if (directive.receiver) or.push({ _id: directive.receiver });
    if (directive.receiverRole) or.push({ role: directive.receiverRole, isBlocked: false });
    if (directive.division) or.push({ assignedDivision: directive.division });
    if (directive.district) or.push({ assignedDistrict: directive.district });
    if (directive.upazila) or.push({ assignedUpazila: directive.upazila });
    if (directive.warehouse) or.push({ assignedWarehouse: directive.warehouse });
    if (or.length) query.$or = or;
    const users = await User.find(query).select("_id name");
    const docs = users.map((u) => ({
      user: u._id,
      title: directive.title,
      message: directive.content,
      type: "directive",
      relatedId: directive._id,
      relatedModel: "Directive",
      url: `/directives/${directive._id}`,
    }));
    if (docs.length) await Notification.insertMany(docs);
  } catch (e) {
    console.error("Directive notification failed:", e.message);
  }
};
