import mongoose from "mongoose";
import AuditLog from "../model/AuditLog.js";
import Attendance from "../model/Attendance.js";
import Branch from "../model/Branch.js";
import EmployeeAssignment from "../model/EmployeeAssignment.js";
import EmployeeTask from "../model/EmployeeTask.js";
import LeaveRequest from "../model/LeaveRequest.js";
import Payroll from "../model/Payroll.js";
import GoodsReceivedNote from "../model/GoodsReceivedNote.js";
import Notification from "../model/Notification.js";
import Order from "../model/Order.js";
import OrderStatusHistory from "../model/OrderStatusHistory.js";
import PurchaseRequest from "../model/PurchaseRequest.js";
import Return from "../model/Return.js";
import Shipment from "../model/Shipment.js";
import SupportTicket from "../model/SupportTicket.js";
import SystemSetting from "../model/SystemSetting.js";
import User from "../model/User.js";
import Warehouse from "../model/Warehouse.js";
import AppError from "../utils/AppError.js";
import { EMPLOYEE_ROLES } from "../utils/employeeRoles.js";
import { auditLog } from "../utils/auditLogger.js";
import { createNotification } from "../NotificationService&controller/notificationService.js";
import { approvePurchaseRequest } from "../PurchaseRequestService&controller/purchaseRequestService.js";
import { getManagedEmployeeIds } from "../utils/employeeHierarchy.js";
import { getAssignedWarehouseIds } from "../utils/employeeRegionAccess.js";
import { getCurrentWorkDate } from "../EmployeeService&controller/hrService.js";

const GLOBAL_ROLES = new Set(["admin", "business-owner"]);
const TEAM_MANAGER_ROLES = new Set(["branch-manager", "operations-manager", "warehouse-manager"]);
// A task awaiting review (submitted) is open work but is NOT an overdue execution item.
// Overdue execution applies only to tasks still in an execution stage.
const EXECUTION_STATUSES = ["pending", "assigned", "accepted", "in_progress", "in-progress", "blocked", "escalated", "done", "returned-for-rework"];
const REVIEW_STATUSES = ["submitted"];
const OPEN_TASK_STATUSES = [...EXECUTION_STATUSES, ...REVIEW_STATUSES];
const SLA_KEYS = {
  "order-processing": ["team.sla.order-processing-hours", 24],
  "order-picking": ["team.sla.pick-not-started-hours", 4],
  "order-packing": ["team.sla.packed-not-dispatched-hours", 24],
  "shipment-assignment": ["team.sla.packed-not-dispatched-hours", 24],
  "purchase-request-review": ["team.sla.purchase-request-pending-hours", 48],
  "support-ticket-assignment": ["team.sla.ticket-open-hours", 24],
  "return-inspection": ["team.sla.return-inspection-hours", 48],
  "grn-receiving": ["team.sla.grn-pending-hours", 24],
  "grn-quality-inspection": ["team.sla.grn-pending-hours", 24],
};
const DEFAULT_ORDER_SLA = ["team.sla.order-processing-hours", 24];
const ENTITY_ROUTES = {
  Order: "orders",
  Shipment: "shipments",
  PurchaseRequest: "purchase-requests",
  PurchaseOrder: "purchase-orders",
  GoodsReceivedNote: "grns",
  GRN: "grns",
  SupportTicket: "support-tickets",
  Return: "returns",
  EmployeeTask: "tasks",
  Expense: "expenses",
  Refund: "refunds",
};

const idString = (value) => String(value?._id || value || "");
const actorRoles = (actor) => typeof actor?.allRoles === "function"
  ? actor.allRoles()
  : [actor?.role, ...(actor?.roles || [])];
const actorHasRole = (actor, role) => actorRoles(actor).includes(role);
const dayStart = (date = new Date()) => new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
const weekStart = (date = new Date()) => {
  const start = dayStart(date);
  start.setUTCDate(start.getUTCDate() - ((start.getUTCDay() + 6) % 7));
  return start;
};
const parseRange = (query = {}) => {
  const from = query.from ? new Date(query.from) : null;
  const to = query.to ? new Date(query.to) : null;
  if ((from && Number.isNaN(from.getTime())) || (to && Number.isNaN(to.getTime()))) {
    throw new AppError("Date filters must be valid dates", 400);
  }
  if (from && /^\d{4}-\d{2}-\d{2}$/.test(String(query.from))) from.setUTCHours(0, 0, 0, 0);
  if (to && /^\d{4}-\d{2}-\d{2}$/.test(String(query.to))) to.setUTCHours(23, 59, 59, 999);
  if (from && to && from > to) throw new AppError("'from' must be before 'to'", 400);
  return { from, to };
};
const activeAssignmentFilter = (now) => ({
  isActive: true,
  activeFrom: { $lte: now },
  $or: [{ activeTo: null }, { activeTo: { $gt: now } }],
});

const resolveScope = async (actor, query = {}) => {
  if (query.branch && !mongoose.isValidObjectId(query.branch)) {
    throw new AppError("Invalid branch filter", 400);
  }
  const roles = actorRoles(actor);
  const isGlobal = roles.some((role) => GLOBAL_ROLES.has(role));
  if (!isGlobal) {
    if (!roles.some((role) => TEAM_MANAGER_ROLES.has(role))) throw new AppError("Team access is not available for this role", 403);
    const now = new Date();
    const activeAssignments = await EmployeeAssignment.find({
      employee: actor._id,
      ...activeAssignmentFilter(now),
    }).select("branch warehouse").lean();
    const assignedBranchIds = [...new Set([
      ...(actor.branch ? [idString(actor.branch)] : []),
      ...activeAssignments.map((assignment) => idString(assignment.branch)).filter(Boolean),
    ])];
    let branchIds = assignedBranchIds;
    if (branchIds.length === 0) {
      const assignedWarehouseIds = [
        actor.assignedWarehouse,
        ...activeAssignments.map((assignment) => assignment.warehouse),
      ].filter(Boolean);
      if (assignedWarehouseIds.length) {
        const warehouses = await Warehouse.find({ _id: { $in: assignedWarehouseIds } }).select("branch").lean();
        branchIds = [...new Set(warehouses.map((warehouse) => idString(warehouse.branch)).filter(Boolean))];
      }
    }
    if (!branchIds.length) throw new AppError("An active branch assignment is required to view the team", 403);
    if (query.branch && !branchIds.includes(idString(query.branch))) {
      throw new AppError("Not authorized for this branch", 403);
    }
    const branchFilter = { _id: { $in: branchIds } };
    if (actor.company) branchFilter.company = actor.company;
    const branches = await Branch.find(branchFilter).select("_id company").lean();
    const validBranchIds = branches.map((branch) => idString(branch._id));
    if (!validBranchIds.length) throw new AppError("An active branch assignment is required to view the team", 403);
    const warehouses = await Warehouse.find({ branch: { $in: validBranchIds } }).select("_id").lean();
    const warehouseIds = warehouses.map((warehouse) => idString(warehouse._id));
    const assignmentQuery = {
      ...activeAssignmentFilter(now),
      $or: [
        { branch: { $in: validBranchIds } },
        ...(warehouseIds.length ? [{ warehouse: { $in: warehouseIds } }] : []),
      ],
    };
    const assignedEmployeeIds = await EmployeeAssignment.find(assignmentQuery).distinct("employee");
    const employeeFilter = {
      role: { $in: EMPLOYEE_ROLES },
      $or: [
        { branch: { $in: validBranchIds } },
        ...(warehouseIds.length ? [{ assignedWarehouse: { $in: warehouseIds } }] : []),
        { _id: { $in: assignedEmployeeIds } },
      ],
      ...(actor.company ? { company: actor.company } : {}),
    };
    const managedIds = await getManagedEmployeeIds(actor);
    employeeFilter._id = { $in: managedIds };
    if (query.branch && !validBranchIds.includes(idString(query.branch))) {
      throw new AppError("Not authorized for this branch", 403);
    }
    return {
      isGlobal: false,
      managerId: actor._id,
      branchIds: validBranchIds,
      warehouseIds,
      employeeFilter,
      company: actor.company || branches[0]?.company,
    };
  }

  let branchIds = null;
  if (query.branch) {
    const branch = await Branch.findById(query.branch).select("_id company").lean();
    if (!branch || (actor.company && idString(branch.company) !== idString(actor.company))) {
      throw new AppError("Branch not found or not authorized", 403);
    }
    branchIds = [idString(branch._id)];
  }
  const employeeFilter = {
    role: { $in: EMPLOYEE_ROLES },
    ...(actor.company ? { company: actor.company } : {}),
    ...(branchIds ? { branch: { $in: branchIds } } : {}),
  };
  const warehouseQuery = branchIds
    ? { branch: { $in: branchIds } }
    : actor.company ? { company: actor.company } : {};
  const warehouseIds = (await Warehouse.find(warehouseQuery).distinct("_id")).map(idString);
  if (branchIds?.length) {
    const assignedEmployeeIds = await EmployeeAssignment.distinct("employee", {
      ...activeAssignmentFilter(new Date()),
      $or: [
        { branch: { $in: branchIds } },
        ...(warehouseIds.length ? [{ warehouse: { $in: warehouseIds } }] : []),
      ],
    });
    employeeFilter.$or = [
      { branch: { $in: branchIds } },
      ...(warehouseIds.length ? [{ assignedWarehouse: { $in: warehouseIds } }] : []),
      ...(assignedEmployeeIds.length ? [{ _id: { $in: assignedEmployeeIds } }] : []),
    ];
    delete employeeFilter.branch;
  }
  return { isGlobal: true, branchIds, warehouseIds, employeeFilter, company: actor.company || null };
};

const taskScopeFilter = (scope, employeeIds = []) => {
  const ors = [];
  if (scope.managerId) {
    const recordScopes = [
      ...(scope.branchIds?.length ? [{ branch: { $in: scope.branchIds } }] : []),
      ...(scope.warehouseIds?.length ? [{ warehouse: { $in: scope.warehouseIds } }] : []),
    ];
    const scopedRecordOrUnscoped = [
      ...recordScopes,
      { branch: null, warehouse: null },
    ];
    const companyFilter = scope.company ? { company: scope.company } : {};
    for (const employeeField of ["assignedTo", "assignedBy"]) {
      if (employeeIds.length) {
        ors.push({
          ...companyFilter,
          $and: [
            { [employeeField]: { $in: employeeIds } },
            { $or: scopedRecordOrUnscoped },
          ],
        });
      }
    }
    if (recordScopes.length) {
      ors.push({
        ...companyFilter,
        assignedBy: scope.managerId,
        $or: recordScopes,
      });
    }
    return ors.length ? { $or: ors } : { _id: { $in: [] } };
  }
  if (scope.branchIds?.length) {
    ors.push({ branch: { $in: scope.branchIds }, ...(scope.company ? { company: scope.company } : {}) });
    if (scope.warehouseIds?.length) {
      ors.push({ warehouse: { $in: scope.warehouseIds }, ...(scope.company ? { company: scope.company } : {}) });
    }
    if (employeeIds.length) {
      ors.push(
        { branch: null, warehouse: null, assignedTo: { $in: employeeIds }, ...(scope.company ? { company: scope.company } : {}) },
      );
    }
  } else if (employeeIds.length) {
    ors.push({ assignedTo: { $in: employeeIds } }, { assignedBy: { $in: employeeIds } });
  }
  if (!scope.branchIds?.length && !scope.warehouseIds?.length && scope.company) {
    return { company: scope.company };
  }
  return ors.length ? { $or: ors } : { _id: { $in: [] } };
};

const activityType = (entry) => {
  const entity = String(entry._id.entity || "");
  const action = String(entry._id.action || "").toLowerCase();
  if (entity === "EmployeeTask") return "tasks";
  if (entity === "Order" || entity === "OrderStatusHistory" || action.includes("order")) return "orders";
  if (entity === "Shipment" || action.includes("shipment")) return "shipments";
  if (["GoodsReceivedNote", "GRN"].includes(entity) || action.includes("grn")) return "grns";
  if ((entity === "SupportTicket" || action.includes("ticket")) && /(resolve|close)/.test(action)) return "ticketsResolved";
  if (entity === "SupportTicket" || action.includes("ticket")) return "tickets";
  if (entity === "PurchaseRequest" || action.includes("purchase-request")) return "purchaseRequests";
  if (entity === "Return" || action.includes("return")) return "returns";
  return entity ? entity[0].toLowerCase() + entity.slice(1) : action || "other";
};

const activityCounts = async (userIds, start, end = null, scope = {}) => {
  if (!userIds.length) return new Map();
  const match = {
    user: { $in: userIds },
    ...(scope.company ? { company: scope.company } : {}),
    ...(scope.branchIds?.length ? { branch: { $in: scope.branchIds } } : {}),
    ...(start ? { timestamp: { $gte: start } } : {}),
  };
  if (end) match.timestamp = { ...(match.timestamp || {}), $lte: end };
  const rows = await AuditLog.aggregate([
    { $match: match },
    { $group: { _id: { user: "$user", entity: "$entity", action: "$action" }, count: { $sum: 1 }, lastAt: { $max: "$timestamp" } } },
  ]);
  const result = new Map();
  for (const row of rows) {
    const userId = idString(row._id.user);
    const counts = result.get(userId) || { byType: {}, lastActivityAt: null };
    const type = activityType(row);
    counts.byType[type] = (counts.byType[type] || 0) + row.count;
    if (!counts.lastActivityAt || row.lastAt > counts.lastActivityAt) counts.lastActivityAt = row.lastAt;
    result.set(userId, counts);
  }
  const taskScope = taskScopeFilter(scope, userIds);
  const taskRows = await EmployeeTask.aggregate([
    { $match: { ...taskScope, "history.actor": { $in: userIds } } },
    { $unwind: "$history" },
    { $match: {
      "history.actor": { $in: userIds },
      "history.status": "completed",
      ...(start || end ? { "history.at": { ...(start ? { $gte: start } : {}), ...(end ? { $lte: end } : {}) } } : {}),
    } },
    { $group: { _id: { user: "$history.actor", taskType: "$taskType" }, count: { $sum: 1 } } },
  ]);
  const taskActivityType = {
    "order-picking": "ordersPicked",
    "order-packing": "ordersPacked",
    "grn-receiving": "grns",
    "grn-quality-inspection": "grns",
    "support-ticket-assignment": "ticketsResolved",
    "return-inspection": "returns",
    "purchase-request-review": "purchaseRequests",
    "shipment-assignment": "shipments",
  };
  for (const row of taskRows) {
    const type = taskActivityType[row._id.taskType];
    if (!type) continue;
    const userId = idString(row._id.user);
    const counts = result.get(userId) || { byType: {}, lastActivityAt: null };
    counts.byType[type] = (counts.byType[type] || 0) + row.count;
    result.set(userId, counts);
  }
  const taskHistoryRows = await EmployeeTask.aggregate([
    { $match: { ...taskScope, "history.actor": { $in: userIds } } },
    { $unwind: "$history" },
    { $match: {
      "history.actor": { $in: userIds },
      "history.status": { $in: ["assigned", "accepted", "in_progress", "in-progress", "submitted", "approved", "returned-for-rework", "closed", "blocked", "done", "completed"] },
      ...(start || end ? { "history.at": { ...(start ? { $gte: start } : {}), ...(end ? { $lte: end } : {}) } } : {}),
    } },
    { $group: {
      _id: { user: "$history.actor", status: "$history.status" },
      count: { $sum: 1 },
      lastAt: { $max: "$history.at" },
    } },
  ]);
  for (const row of taskHistoryRows) {
    const userId = idString(row._id.user);
    const counts = result.get(userId) || { byType: {}, lastActivityAt: null };
    counts.byType.tasks = (counts.byType.tasks || 0) + row.count;
    if (!counts.lastActivityAt || row.lastAt > counts.lastActivityAt) counts.lastActivityAt = row.lastAt;
    result.set(userId, counts);
  }
  return result;
};

const taskCounts = async (employeeIds, scope, now = new Date()) => {
  if (!employeeIds.length) return new Map();
  const rows = await EmployeeTask.aggregate([
    { $match: { ...taskScopeFilter(scope, employeeIds), assignedTo: { $in: employeeIds } } },
    { $group: {
      _id: "$assignedTo",
      openTasks: { $sum: { $cond: [{ $in: ["$status", OPEN_TASK_STATUSES] }, 1, 0] } },
      overdueTasks: { $sum: { $cond: [{ $and: [{ $in: ["$status", EXECUTION_STATUSES] }, { $ne: [{ $ifNull: ["$dueDate", null] }, null] }, { $lt: ["$dueDate", now] }] }, 1, 0] } },
    } },
  ]);
  return new Map(rows.map((row) => [idString(row._id), { openTasks: row.openTasks, overdueTasks: row.overdueTasks }]));
};

const workCountDefaults = () => ({
  assigned: 0,
  submitted: 0,
  approved: 0,
  returned: 0,
  overdue: 0,
  tasks: 0,
  ordersPicked: 0,
  ordersPacked: 0,
  grns: 0,
  shipments: 0,
  lastActivityAt: null,
});

const inPeriod = (value, from, to) => {
  const date = value ? new Date(value) : null;
  return Boolean(date && (!from || date >= from) && (!to || date <= to));
};

const workCounts = async (employeeIds, scope, range = {}, now = new Date()) => {
  const result = new Map(employeeIds.map((id) => [idString(id), workCountDefaults()]));
  if (!employeeIds.length) return result;
  const from = range.from || new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const to = range.to || now;
  const taskFilter = {
    $and: [
      taskScopeFilter(scope, employeeIds),
      { $or: [
      { assignedTo: { $in: employeeIds } },
      { assignedBy: { $in: employeeIds } },
      { "history.actor": { $in: employeeIds } },
      { "history.assignedTo": { $in: employeeIds } },
      ] },
    ],
  };
  const tasks = await EmployeeTask.find(taskFilter)
    .select("assignedTo dueDate status history")
    .lean();
  for (const task of tasks) {
    const assignedTo = idString(task.assignedTo);
    if (task.dueDate && task.dueDate < now && EXECUTION_STATUSES.includes(task.status) &&
      task.dueDate >= from && task.dueDate <= to) {
      const counts = result.get(assignedTo);
      if (counts) counts.overdue += 1;
    }
    for (const event of task.history || []) {
      if (!inPeriod(event.at, from, to)) continue;
      const assigneeId = idString(event.assignedTo || task.assignedTo);
      const actorId = idString(event.actor);
      const actorOrAssigneeId = result.has(actorId) ? actorId : assigneeId;
      const counts = result.get(actorOrAssigneeId);
      if (counts && event.at) {
        if (!counts.lastActivityAt || new Date(event.at) > new Date(counts.lastActivityAt)) {
          counts.lastActivityAt = new Date(event.at);
        }
        counts.tasks += 1;
      }
      if (event.status === "assigned" && result.has(assigneeId)) result.get(assigneeId).assigned += 1;
      if (event.status === "submitted" && result.has(actorId)) result.get(actorId).submitted += 1;
      if (event.status === "approved" && result.has(assigneeId)) result.get(assigneeId).approved += 1;
      if (event.status === "returned-for-rework" && result.has(assigneeId)) result.get(assigneeId).returned += 1;
    }
  }
  const eventRange = { $gte: from, $lte: to };
  const scopedOrderIds = scope.warehouseIds?.length
    ? await Order.find({
      warehouse: { $in: scope.warehouseIds },
      ...(scope.company ? { company: scope.company } : {}),
    }).distinct("_id")
    : [];
  const warehouseFilter = scope.warehouseIds?.length ? { warehouse: { $in: scope.warehouseIds } } : { _id: { $in: [] } };
  const [orderEvents, grns, shipments] = await Promise.all([
    scopedOrderIds.length ? OrderStatusHistory.find({
      actor: { $in: employeeIds },
      order: { $in: scopedOrderIds },
      status: { $in: ["picking", "packed"] },
      occurredAt: eventRange,
    }).select("actor status").lean() : [],
    GoodsReceivedNote.find({
      ...warehouseFilter,
      receivedBy: { $in: employeeIds },
      receivedAt: eventRange,
      status: { $ne: "cancelled" },
    }).select("receivedBy").lean(),
    Shipment.find({
      ...warehouseFilter,
      updatedBy: { $in: employeeIds },
      updatedAt: eventRange,
      status: { $in: ["picked-up", "in-transit", "out-for-delivery", "delivered"] },
    }).select("updatedBy").lean(),
  ]);
  for (const event of orderEvents) {
    const counts = result.get(idString(event.actor));
    if (counts) counts[event.status === "picking" ? "ordersPicked" : "ordersPacked"] += 1;
  }
  for (const event of grns) {
    const counts = result.get(idString(event.receivedBy));
    if (counts) counts.grns += 1;
  }
  for (const event of shipments) {
    const counts = result.get(idString(event.updatedBy));
    if (counts) counts.shipments += 1;
  }
  return result;
};

const filterDates = (range) => {
  const filter = {};
  if (range.from || range.to) {
    filter.timestamp = {};
    if (range.from) filter.timestamp.$gte = range.from;
    if (range.to) filter.timestamp.$lte = range.to;
  }
  return filter;
};

const buildTeamRoster = async (query, actor) => {
  const scope = await resolveScope(actor, query);
  const range = parseRange(query);
  const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 20, 1), 100);
  const filter = { ...scope.employeeFilter };
  if (query.role) {
    if (!EMPLOYEE_ROLES.includes(query.role)) throw new AppError("Invalid employee role filter", 400);
    filter.role = query.role;
  }
  if (query.status === "active") filter.status = "active";
  if (query.status === "inactive") filter.status = { $ne: "active" };
  if (query.status && !["active", "inactive"].includes(query.status)) throw new AppError("Invalid employee status filter", 400);
  const [employees, total] = await Promise.all([
    User.find(filter).select("name role status isBlocked employeeId branch assignedWarehouse company").sort({ name: 1 })
      .skip((page - 1) * limit).limit(limit).lean(),
    User.countDocuments(filter),
  ]);
  const ids = employees.map((employee) => employee._id);
  const now = new Date();
  const date = await getCurrentWorkDate(scope.company || actor.company, now);
  const [attendance, selectedCounts, todayCounts, thisWeekCounts, taskWorkCounts, workCountRows] = await Promise.all([
    Attendance.find({ employee: { $in: ids }, workDate: date }).select("employee checkInAt checkOutAt status checkOutNote lateMinutes earlyLeaveMinutes absenceReason").lean(),
    activityCounts(ids, range.from, range.to, scope),
    activityCounts(ids, dayStart(now), null, scope),
    activityCounts(ids, weekStart(now), null, scope),
    taskCounts(ids, scope, now),
    workCounts(ids, scope, range, now),
  ]);
  const attendanceByEmployee = new Map(attendance.map((item) => [idString(item.employee), item]));
  const items = employees.map((employee) => {
    const userId = idString(employee._id);
    const attendanceItem = attendanceByEmployee.get(userId);
    const selected = selectedCounts.get(userId) || { byType: {}, lastActivityAt: null };
    const week = thisWeekCounts.get(userId) || { byType: {} };
    const tasks = taskWorkCounts.get(userId) || { openTasks: 0, overdueTasks: 0 };
    const counts = workCountRows.get(userId) || workCountDefaults();
    const lastActivityAt = counts.lastActivityAt && (!selected.lastActivityAt || new Date(counts.lastActivityAt) > new Date(selected.lastActivityAt))
      ? counts.lastActivityAt
      : selected.lastActivityAt;
    const activityByType = { ...selected.byType };
    if (counts.tasks > 0) activityByType.tasks = (activityByType.tasks || 0) + counts.tasks;
    return {
      ...employee,
      activity: {
        byType: activityByType,
        todayByType: todayCounts.get(userId)?.byType || {},
        weekByType: week.byType,
        lastActivityAt,
      },
      attendance: {
        checkedIn: Boolean(attendanceItem),
        checkInAt: attendanceItem?.checkInAt || null,
        checkOutAt: attendanceItem?.checkOutAt || null,
        status: attendanceItem?.status || "not-recorded",
        earlyLeaveReason: attendanceItem?.status === "early-left" ? attendanceItem.checkOutNote || "" : "",
        lateMinutes: attendanceItem?.lateMinutes || 0,
        absenceReason: attendanceItem?.absenceReason || "",
      },
      ...counts,
      openTasks: tasks.openTasks || 0,
      overdueTasks: tasks.overdueTasks || 0,
    };
  });
  return { items, total, page, pages: Math.ceil(total / limit), branchIds: scope.branchIds || [] };
};

const ensureEmployeeInScope = async (employeeId, query, actor) => {
  if (!mongoose.isValidObjectId(employeeId)) throw new AppError("Employee not found", 404);
  const scope = await resolveScope(actor, query);
  const employee = await User.findOne({ $and: [scope.employeeFilter, { _id: employeeId }] })
    .select("name role status employeeId branch assignedWarehouse company").lean();
  if (!employee) throw new AppError("Employee not found in your team scope", 404);
  return { employee, scope };
};

const loadSlaThresholds = async (company) => {
  const defaults = Object.fromEntries(Object.values(SLA_KEYS).concat([DEFAULT_ORDER_SLA]).map(([key, fallback]) => [key, fallback]));
  if (!company) return defaults;
  const settings = await SystemSetting.find({ company, key: { $in: Object.keys(defaults) }, isActive: true })
    .select("key value").lean();
  for (const setting of settings) {
    const value = Number(setting.value);
    if (!Number.isFinite(value) || value <= 0) throw new AppError(`Configured team SLA is invalid: ${setting.key}`, 409);
    defaults[setting.key] = value;
  }
  return defaults;
};

const getTaskSla = (task, thresholds) => {
  const config = task.taskType === "order-picking" && ["in-progress", "escalated"].includes(task.status)
    ? DEFAULT_ORDER_SLA
    : SLA_KEYS[task.taskType];
  if (!config) return null;
  return thresholds[config[0]];
};

const taskLink = (task) => {
  if (task.relatedEntityId && task.relatedEntity) {
    const route = ENTITY_ROUTES[task.relatedEntity];
    if (route) return `/staff/${route}/${task.relatedEntityId}`;
  }
  return `/staff/tasks/${task._id}`;
};

const currentTaskStatusAt = (task) => {
  const history = Array.isArray(task.history) ? task.history : [];
  const currentEntry = [...history].reverse().find((entry) => entry.status === task.status);
  return currentEntry?.at || task.updatedAt || task.createdAt;
};

const mapTask = (task, now = new Date()) => ({
  ...task,
  blockedReason: task.blockedReason || "",
  ageHours: Math.max(0, (now - new Date(task.createdAt)) / 3600000),
  statusAgeHours: Math.max(0, (now - new Date(currentTaskStatusAt(task))) / 3600000),
  overdue: Boolean(task.dueDate && new Date(task.dueDate) < now && EXECUTION_STATUSES.includes(task.status)),
  link: taskLink(task),
});

const getEmployeeDetail = async (employeeId, query, actor) => {
  const { employee, scope } = await ensureEmployeeInScope(employeeId, query, actor);
  const range = parseRange(query);
  const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 50, 1), 100);
  const auditFilter = { user: employee._id, ...filterDates(range) };
  const taskFilter = {
    ...taskScopeFilter(scope, [employee._id]),
    assignedTo: employee._id,
  };
  const scopedAuditFilter = {
    ...auditFilter,
    ...(scope.company ? { company: scope.company } : {}),
    ...(scope.branchIds?.length ? { branch: { $in: scope.branchIds } } : {}),
  };
  const [events, totalActivity, tasks] = await Promise.all([
    AuditLog.find(scopedAuditFilter).sort({ timestamp: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    AuditLog.countDocuments(scopedAuditFilter),
    EmployeeTask.find(taskFilter).sort({ createdAt: -1 }).limit(200).lean(),
  ]);
  const openQueue = tasks
    .filter((task) => OPEN_TASK_STATUSES.includes(task.status) && !["approved", "closed", "submitted"].includes(task.status))
    .map((task) => mapTask(task));
  const submitted = tasks
    .filter((task) => ["submitted", "approved", "returned-for-rework", "closed", "done", "completed"].includes(task.status))
    .map((task) => mapTask(task));
  const taskActivity = tasks.flatMap((task) => (task.history || [])
    .filter((event) => event.actor && event.at)
    .filter((event) => String(event.actor) === String(employee._id))
    .map((event) => ({
      _id: `${task._id}-${event.status}-${new Date(event.at).getTime()}`,
      timestamp: event.at,
      action: `employee-task.${event.status}`,
      entity: "EmployeeTask",
      entityId: task._id,
      branch: task.branch || null,
      link: `/staff/tasks/${task._id}`,
      changes: { title: task.title, status: event.status, note: event.note || "" },
    })));
  const activityItems = [
    ...events.map((event) => ({
      ...event,
      link: event.entity && ENTITY_ROUTES[event.entity] && event.entityId
        ? `/staff/${ENTITY_ROUTES[event.entity]}/${event.entityId}`
        : null,
    })),
    ...taskActivity,
  ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).slice(0, limit);
  return {
    employee,
    activity: {
      items: activityItems,
      total: totalActivity + taskActivity.length,
      page,
      pages: Math.ceil(totalActivity / limit),
    },
    workQueue: openQueue,
    completed: submitted,
    branchIds: scope.branchIds || [],
  };
};

const getStuckWork = async (query, actor) => {
  const scope = await resolveScope(actor, query);
  const memberIds = await User.find(scope.employeeFilter).distinct("_id");
  const thresholds = await loadSlaThresholds(scope.company);
  const filter = {
    ...taskScopeFilter(scope, memberIds),
    status: { $in: EXECUTION_STATUSES },
  };
  if (query.status && query.status !== "all") filter.status = query.status;
  const candidates = await EmployeeTask.find(filter)
    .populate("assignedTo", "name role")
    .sort({ createdAt: 1 })
    .limit(500)
    .lean();
  const now = new Date();
  const withSla = candidates.map((task) => {
    const thresholdHours = getTaskSla(task, thresholds);
    if (thresholdHours === null) return null;
    const statusAgeHours = Math.max(0, (now - new Date(currentTaskStatusAt(task))) / 3600000);
    return statusAgeHours > thresholdHours ? {
      ...mapTask(task, now),
      thresholdHours,
      waitingOn: task.assignedTo?.name || "Unassigned",
      reason: task.nextAction || task.rejectionReason || task.notes || task.description || "No blocker note recorded",
    } : null;
  });
  const items = withSla.filter(Boolean);

  if (scope.warehouseIds.length) {
    const warehouseIds = scope.warehouseIds;
    const orderFilter = {
      warehouse: { $in: warehouseIds },
      orderStatus: { $in: ["processing", "picking", "packed", "ready-for-dispatch"] },
      ...(scope.company ? { company: scope.company } : {}),
    };
    const [orders, requests, orderIds, grns, shipments] = await Promise.all([
      Order.find(orderFilter).select("orderNumber orderStatus warehouse note createdAt updatedAt").sort({ updatedAt: 1 }).limit(500).lean(),
      PurchaseRequest.find({ targetWarehouse: { $in: warehouseIds }, status: "submitted" }).select("requestNumber targetWarehouse notes submittedAt createdAt").sort({ submittedAt: 1 }).limit(500).lean(),
      Order.find({ warehouse: { $in: warehouseIds }, ...(scope.company ? { company: scope.company } : {}) }).distinct("_id"),
      GoodsReceivedNote.find({ warehouse: { $in: warehouseIds }, status: "pending-quality-inspection" }).select("grnNumber warehouse status notes receivedAt createdAt updatedAt").sort({ receivedAt: 1 }).limit(500).lean(),
      Shipment.find({ warehouse: { $in: warehouseIds }, status: "booked" }).select("shipmentNumber warehouse status notes createdAt updatedAt").sort({ createdAt: 1 }).limit(500).lean(),
    ]);
    const statusOrderIds = orders.map((order) => order._id);
    const statusHistory = statusOrderIds.length ? await OrderStatusHistory.aggregate([
      { $match: { order: { $in: statusOrderIds } } },
      { $sort: { occurredAt: -1 } },
      { $group: { _id: "$order", status: { $first: "$status" }, at: { $first: "$occurredAt" }, actorName: { $first: "$actorName" }, note: { $first: "$note" } } },
    ]) : [];
    const historyByOrder = new Map(statusHistory.map((entry) => [idString(entry._id), entry]));
    for (const order of orders) {
      const history = historyByOrder.get(idString(order._id));
      if (!history || history.status !== order.orderStatus) continue;
      const key = order.orderStatus === "picking"
        ? "team.sla.pick-not-started-hours"
        : ["packed", "ready-for-dispatch"].includes(order.orderStatus)
          ? "team.sla.packed-not-dispatched-hours"
          : "team.sla.order-processing-hours";
      const age = Math.max(0, (now - new Date(history.at)) / 3600000);
      if (age <= thresholds[key]) continue;
      items.push({
        _id: order._id,
        kind: "Order",
        title: `Order ${order.orderNumber}`,
        status: order.orderStatus,
        createdAt: order.createdAt,
        ageHours: Math.max(0, (now - new Date(order.createdAt)) / 3600000),
        statusAgeHours: age,
        thresholdHours: thresholds[key],
        waitingOn: "Warehouse team",
        reason: history.note || order.note || "No blocker note recorded",
        link: `/staff/orders/${order._id}`,
      });
    }

    const requestRecords = await Promise.all(requests.map(async (request) => {
      const age = request.submittedAt ? Math.max(0, (now - new Date(request.submittedAt)) / 3600000) : 0;
      return age > thresholds["team.sla.purchase-request-pending-hours"] ? {
        _id: request._id,
        kind: "PurchaseRequest",
        title: `Purchase request ${request.requestNumber || ""}`.trim(),
        status: "submitted",
        createdAt: request.createdAt,
        ageHours: Math.max(0, (now - new Date(request.createdAt)) / 3600000),
        statusAgeHours: age,
        thresholdHours: thresholds["team.sla.purchase-request-pending-hours"],
        waitingOn: "Approver",
        reason: request.notes || "No approval note recorded",
        link: `/staff/purchase-requests/${request._id}`,
      } : null;
    }));
    items.push(...requestRecords.filter(Boolean));

    const [ticketRecords, returnRecords] = await Promise.all([
      memberIds.length || orderIds.length ? SupportTicket.find({
        $or: [
          ...(memberIds.length ? [{ assignedTo: { $in: memberIds } }] : []),
          ...(orderIds.length ? [{ order: { $in: orderIds } }] : []),
        ],
        status: { $in: ["open", "in-progress", "reopened"] },
      }).populate({ path: "assignedTo", select: "name", match: { _id: { $in: memberIds } } })
        .sort({ createdAt: 1 }).limit(500).lean() : [],
      orderIds.length ? Return.find({
        $or: [
          { warehouse: { $in: warehouseIds } },
          { warehouse: null, order: { $in: orderIds } },
        ],
        status: "quality-inspection",
      }).select("order warehouse status description inspectionNotes statusHistory createdAt updatedAt").sort({ updatedAt: 1 }).limit(500).lean() : [],
    ]);
    for (const ticket of ticketRecords) {
      const age = Math.max(0, (now - new Date(ticket.updatedAt || ticket.createdAt)) / 3600000);
      if (age <= thresholds["team.sla.ticket-open-hours"]) continue;
      items.push({
        _id: ticket._id,
        kind: "SupportTicket",
        title: `${ticket.ticketNumber}: ${ticket.subject}`,
        status: ticket.status,
        createdAt: ticket.createdAt,
        ageHours: Math.max(0, (now - new Date(ticket.createdAt)) / 3600000),
        statusAgeHours: age,
        thresholdHours: thresholds["team.sla.ticket-open-hours"],
        waitingOn: ticket.assignedTo?.name || "Support team",
        reason: ticket.resolution || ticket.description || "No blocker note recorded",
        link: `/staff/support-tickets/${ticket._id}`,
      });
    }
    for (const record of returnRecords) {
      const currentStatus = [...(record.statusHistory || [])].reverse().find((entry) => entry.status === record.status);
      const statusAt = currentStatus?.at || record.updatedAt || record.createdAt;
      const age = Math.max(0, (now - new Date(statusAt)) / 3600000);
      if (age <= thresholds["team.sla.return-inspection-hours"]) continue;
      items.push({
        _id: record._id,
        kind: "Return",
        title: "Return awaiting inspection",
        status: record.status,
        createdAt: record.createdAt,
        ageHours: Math.max(0, (now - new Date(record.createdAt)) / 3600000),
        statusAgeHours: age,
        thresholdHours: thresholds["team.sla.return-inspection-hours"],
        waitingOn: "Inspector",
        reason: record.inspectionNotes || record.description || "No inspection note recorded",
        link: `/staff/returns/${record._id}`,
      });
    }
    for (const record of grns) {
      const age = Math.max(0, (now - new Date(record.receivedAt || record.updatedAt || record.createdAt)) / 3600000);
      if (age <= thresholds["team.sla.grn-pending-hours"]) continue;
      items.push({
        _id: record._id,
        kind: "GoodsReceivedNote",
        title: `GRN ${record.grnNumber || ""}`.trim(),
        status: record.status,
        createdAt: record.createdAt,
        ageHours: Math.max(0, (now - new Date(record.createdAt)) / 3600000),
        statusAgeHours: age,
        thresholdHours: thresholds["team.sla.grn-pending-hours"],
        waitingOn: "Receiving / quality team",
        reason: record.notes || "No blocker note recorded",
        link: `/staff/grns/${record._id}`,
      });
    }
    for (const record of shipments) {
      const age = Math.max(0, (now - new Date(record.createdAt)) / 3600000);
      if (age <= thresholds["team.sla.packed-not-dispatched-hours"]) continue;
      items.push({
        _id: record._id,
        kind: "Shipment",
        title: `Shipment ${record.shipmentNumber || ""}`.trim(),
        status: record.status,
        createdAt: record.createdAt,
        ageHours: age,
        statusAgeHours: age,
        thresholdHours: thresholds["team.sla.packed-not-dispatched-hours"],
        waitingOn: "Dispatch team",
        reason: record.notes || "No dispatch note recorded",
        link: `/staff/shipments/${record._id}`,
      });
    }
  }
  items.sort((left, right) => right.statusAgeHours - left.statusAgeHours);
  const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 20, 1), 100);
  return { items: items.slice((page - 1) * limit, page * limit), total: items.length, page, pages: Math.ceil(items.length / limit) };
};

export const getTeam = buildTeamRoster;

export const getWorkOverview = async (query, actor) => {
  if (!actorRoles(actor).some((role) => GLOBAL_ROLES.has(role))) {
    throw new AppError("Work & Team Overview is read-only for owners and admins", 403);
  }
  const scope = await resolveScope(actor, query);
  const range = parseRange(query);
  const now = new Date();
  const from = range.from || new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const to = range.to || now;
  const fromDate = from.toISOString().slice(0, 10);
  const toDate = to.toISOString().slice(0, 10);
  const employeeFilter = { ...scope.employeeFilter };
  if (query.employee) {
    if (!mongoose.isValidObjectId(query.employee)) throw new AppError("Invalid employee filter", 400);
    employeeFilter.$and = [
      ...(employeeFilter.$and || []),
      { _id: query.employee },
    ];
  }
  const [employees, branches] = await Promise.all([
    User.find(employeeFilter).select("name role employeeId branch assignedWarehouse").sort({ name: 1 }).limit(500).lean(),
    Branch.find(scope.company ? { company: scope.company } : {}).select("name code").sort({ name: 1 }).lean(),
  ]);
  const employeeIds = employees.map((employee) => employee._id);
  if (!employeeIds.length) return { range: { from: fromDate, to: toDate }, branches, employees: [] };
  const taskFilter = taskScopeFilter(scope, employeeIds);
  const periodFilter = [];
  let periodCursor = new Date(Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), 1));
  const periodEnd = new Date(Date.UTC(to.getUTCFullYear(), to.getUTCMonth(), 1));
  while (periodCursor <= periodEnd) {
    periodFilter.push(`${periodCursor.getUTCFullYear()}-${String(periodCursor.getUTCMonth() + 1).padStart(2, "0")}`);
    periodCursor = new Date(Date.UTC(periodCursor.getUTCFullYear(), periodCursor.getUTCMonth() + 1, 1));
  }
  const payrollQuery = Payroll.find({
    employee: { $in: employeeIds },
    period: periodFilter,
  });
  if (!actorRoles(actor).includes("admin")) payrollQuery.select("-generatedAt -createdAt -updatedAt");

  const [tasks, attendance, counts, leaveRequests, payroll] = await Promise.all([
    EmployeeTask.find({
      $and: [
        taskFilter,
        { $or: [
          { assignedTo: { $in: employeeIds } },
          { assignedBy: { $in: employeeIds } },
          { "history.actor": { $in: employeeIds } },
        ] },
      ],
    })
      .populate("assignedTo", "name role employeeId")
      .populate("assignedBy", "name role employeeId")
      .sort({ createdAt: -1 })
      .limit(2000)
      .lean(),
    Attendance.find({
      employee: { $in: employeeIds },
      workDate: { $gte: fromDate, $lte: toDate },
    }).sort({ workDate: -1 }).lean(),
    workCounts(employeeIds, scope, { from, to }, now),
    LeaveRequest.find({
      employee: { $in: employeeIds },
      fromDate: { $lte: toDate },
      toDate: { $gte: fromDate },
    })
      .populate("employee", "name role employeeId")
      .populate("reviewedBy", "name role employeeId")
      .sort({ fromDate: -1 })
      .lean(),
    payrollQuery
      .populate("employee", "name role employeeId")
      .populate("paidBy", "name role employeeId")
      .sort({ period: -1 })
      .lean(),
  ]);
  const inRangeTasks = tasks.filter((task) =>
    inPeriod(task.createdAt, from, to) || (task.history || []).some((event) => inPeriod(event.at, from, to))
  );
  const ancestorIds = new Set();
  for (const task of inRangeTasks) {
    if (task.parentTask) ancestorIds.add(idString(task.parentTask));
  }
  const taskById = new Map(tasks.map((task) => [idString(task._id), task]));
  while (ancestorIds.size) {
    const missingIds = [...ancestorIds].filter((id) => !taskById.has(id));
    ancestorIds.clear();
    if (!missingIds.length) break;
    const ancestors = await EmployeeTask.find({
      _id: { $in: missingIds },
      ...(scope.company ? { company: scope.company } : {}),
    }).populate("assignedTo", "name role employeeId")
      .populate("assignedBy", "name role employeeId")
      .lean();
    for (const ancestor of ancestors) {
      taskById.set(idString(ancestor._id), ancestor);
      if (ancestor.parentTask) ancestorIds.add(idString(ancestor.parentTask));
    }
  }
  const recordLinks = new Map(employeeIds.map((id) => [idString(id), {
    assigned: new Map(),
    submitted: new Map(),
    approved: new Map(),
    returned: new Map(),
    overdue: new Map(),
    ordersPicked: new Map(),
    ordersPacked: new Map(),
    grns: new Map(),
    shipments: new Map(),
    attendance: new Map(),
  }]));
  const addRecord = (employeeId, metric, id, label, href) => {
    const links = recordLinks.get(idString(employeeId))?.[metric];
    if (links && id) links.set(idString(id), { id, label, href });
  };
  for (const task of inRangeTasks) {
    const label = task.taskNumber || task.title;
    for (const event of task.history || []) {
      if (!inPeriod(event.at, from, to)) continue;
      const assigneeId = idString(event.assignedTo || task.assignedTo);
      const actorId = idString(event.actor);
      const href = `/staff/tasks/${task._id}`;
      if (event.status === "assigned") addRecord(assigneeId, "assigned", task._id, label, href);
      if (event.status === "submitted") addRecord(actorId, "submitted", task._id, label, href);
      if (event.status === "approved") addRecord(assigneeId, "approved", task._id, label, href);
      if (event.status === "returned-for-rework") addRecord(assigneeId, "returned", task._id, label, href);
    }
    if (task.dueDate && task.dueDate < now && EXECUTION_STATUSES.includes(task.status) &&
      task.dueDate >= from && task.dueDate <= to) {
      addRecord(idString(task.assignedTo), "overdue", task._id, label, `/staff/tasks/${task._id}`);
    }
  }
  const scopedOrderIds = scope.warehouseIds?.length
    ? await Order.find({
      warehouse: { $in: scope.warehouseIds },
      ...(scope.company ? { company: scope.company } : {}),
    }).distinct("_id")
    : [];
  const warehouseFilter = scope.warehouseIds?.length ? { warehouse: { $in: scope.warehouseIds } } : { _id: { $in: [] } };
  const orderEvents = scopedOrderIds.length ? await OrderStatusHistory.find({
    actor: { $in: employeeIds },
    order: { $in: scopedOrderIds },
    status: { $in: ["picking", "packed"] },
    occurredAt: { $gte: from, $lte: to },
  }).populate("order", "orderNumber").select("actor status order").lean() : [];
  const [grnEvents, shipmentEvents] = await Promise.all([
    GoodsReceivedNote.find({ ...warehouseFilter, receivedBy: { $in: employeeIds }, receivedAt: { $gte: from, $lte: to } })
      .select("receivedBy grnNumber").lean(),
    Shipment.find({
      ...warehouseFilter,
      updatedBy: { $in: employeeIds },
      updatedAt: { $gte: from, $lte: to },
      status: { $in: ["picked-up", "in-transit", "out-for-delivery", "delivered"] },
    }).select("updatedBy shipmentNumber").lean(),
  ]);
  for (const event of orderEvents) {
    const metric = event.status === "picking" ? "ordersPicked" : "ordersPacked";
    addRecord(event.actor, metric, event.order?._id, `Order ${event.order?.orderNumber || event.order?._id || ""}`, `/staff/orders/${event.order?._id}`);
  }
  for (const event of grnEvents) addRecord(event.receivedBy, "grns", event._id, event.grnNumber || "Goods receipt", `/staff/grns/${event._id}`);
  for (const event of shipmentEvents) addRecord(event.updatedBy, "shipments", event._id, event.shipmentNumber || "Shipment", `/staff/shipments/${event._id}`);
  for (const attendanceItem of attendance) {
    addRecord(
      attendanceItem.employee,
      "attendance",
      attendanceItem._id,
      `${attendanceItem.workDate} · ${attendanceItem.status}`,
      `/staff/attendance?employee=${attendanceItem.employee}&fromDate=${attendanceItem.workDate}&toDate=${attendanceItem.workDate}`,
    );
  }
  const employeesData = employees.map((employee) => {
    const employeeId = idString(employee._id);
    const employeeTasks = inRangeTasks.filter((task) => idString(task.assignedTo) === employeeId);
    const attendanceItems = attendance.filter((item) => idString(item.employee) === employeeId);
    const leaveItems = leaveRequests.filter((item) => idString(item.employee?._id || item.employee) === employeeId);
    const payrollItems = payroll.filter((item) => idString(item.employee?._id || item.employee) === employeeId);
    const completedWithDueDate = employeeTasks.filter((task) =>
      task.dueDate && (task.submittedAt || task.completedAt || ["submitted", "approved", "closed", "completed", "done"].includes(task.status))
    );
    const onTime = completedWithDueDate.filter((task) =>
      new Date(task.submittedAt || task.completedAt || task.updatedAt) <= new Date(task.dueDate)
    ).length;
    const recordMap = recordLinks.get(employeeId);
    const metrics = counts.get(employeeId) || workCountDefaults();
    const records = Object.fromEntries(Object.entries(recordMap).map(([key, links]) => [key, [...links.values()]]));
    const taskDetails = employeeTasks.map((task) => {
      const path = [];
      const visited = new Set();
      let current = task;
      while (current && !visited.has(idString(current._id))) {
        visited.add(idString(current._id));
        path.unshift({
          id: current._id,
          taskNumber: current.taskNumber,
          title: current.title,
          status: current.status,
          assignedBy: current.assignedBy?.name || current.assignedByName || "",
          assignedTo: current.assignedTo?.name || current.assignedToName || "",
          assignedAt: current.createdAt,
          submittedAt: current.submittedAt || null,
          reviewedAt: current.approvedAt || current.returnedAt || null,
          href: `/staff/tasks/${current._id}`,
        });
        current = current.parentTask ? taskById.get(idString(current.parentTask)) : null;
      }
      return {
        ...task,
        href: `/staff/tasks/${task._id}`,
        result: task.result || null,
        workChain: path,
      };
    });
    return {
      employee,
      metrics,
      records,
      tasks: taskDetails,
      attendance: attendanceItems,
      leaveRequests: leaveItems,
      payroll: payrollItems,
      onTimeRatePct: completedWithDueDate.length ? Math.round((onTime / completedWithDueDate.length) * 100) : null,
      onTimeTaskCount: completedWithDueDate.length,
    };
  });
  return { range: { from: fromDate, to: toDate }, branches, employees: employeesData };
};

export const getMyWork = async (query, actor) => {
  const range = parseRange(query);
  const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 50, 1), 100);
  const filter = { user: actor._id, ...filterDates(range) };
  const [events, total, tasks] = await Promise.all([
    AuditLog.find(filter).sort({ timestamp: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    AuditLog.countDocuments(filter),
    EmployeeTask.find({ assignedTo: actor._id }).sort({ createdAt: -1 }).limit(200).lean(),
  ]);
  return {
    activity: events.map((event) => ({
      ...event,
      link: event.entity && ENTITY_ROUTES[event.entity] && event.entityId
        ? `/staff/${ENTITY_ROUTES[event.entity]}/${event.entityId}`
        : null,
    })),
    total,
    page,
    pages: Math.ceil(total / limit),
    workQueue: tasks
      .filter((task) => OPEN_TASK_STATUSES.includes(task.status) && !["approved", "closed", "submitted"].includes(task.status))
      .map((task) => mapTask(task)),
    completed: tasks
      .filter((task) => ["submitted", "approved", "returned-for-rework", "closed", "done", "completed"].includes(task.status))
      .map((task) => mapTask(task)),
  };
};

export const getTeamDetail = getEmployeeDetail;
export const getTeamStuckWork = getStuckWork;

export const getOverdueWork = async (query, actor) => {
  const scope = await resolveScope(actor, query);
  const memberIds = await User.find(scope.employeeFilter).distinct("_id");
  const filter = {
    ...taskScopeFilter(scope, memberIds),
    status: { $in: EXECUTION_STATUSES },
    dueDate: { $type: "date", $lt: new Date() },
  };
  const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 20, 1), 100);
  const [tasks, total] = await Promise.all([
    EmployeeTask.find(filter).populate("assignedTo", "name role").sort({ dueDate: 1 })
      .skip((page - 1) * limit).limit(limit).lean(),
    EmployeeTask.countDocuments(filter),
  ]);
  return {
    items: tasks.map((task) => mapTask(task)),
    total,
    page,
    pages: Math.ceil(total / limit),
  };
};

export const getTeamSummary = async (actor) => {
  const scope = await resolveScope(actor, {});
  const memberIds = await User.find(scope.employeeFilter).distinct("_id");
  const tasksFilter = { ...taskScopeFilter(scope, memberIds), status: { $in: EXECUTION_STATUSES } };
  const now = new Date();
  const [stuck, overdueTasks, todayActivities, teamSize] = await Promise.all([
    getStuckWork({ limit: 1 }, actor),
    EmployeeTask.countDocuments({ ...tasksFilter, dueDate: { $type: "date", $lt: now } }),
    AuditLog.countDocuments({
      user: { $in: memberIds },
      ...(scope.company ? { company: scope.company } : {}),
      ...(scope.branchIds?.length ? { branch: { $in: scope.branchIds } } : {}),
      timestamp: { $gte: dayStart(now) },
    }),
    User.countDocuments(scope.employeeFilter),
  ]);
  return { stuck: stuck.total, overdueTasks, teamToday: todayActivities, teamSize };
};

const assertTaskInScope = async (taskId, query, actor) => {
  if (!mongoose.isValidObjectId(taskId)) throw new AppError("Work item not found", 404);
  const scope = await resolveScope(actor, query);
  const memberIds = await User.find(scope.employeeFilter).distinct("_id");
  const filter = { ...taskScopeFilter(scope, memberIds), _id: taskId };
  const task = await EmployeeTask.findOne(filter);
  if (!task) throw new AppError("Work item not found in your team scope", 404);
  return { task, scope };
};

const ensureReassignmentPermission = (actor) => {
  if (!actorRoles(actor).some((role) => GLOBAL_ROLES.has(role) || role === "branch-manager" || role === "operations-manager")) {
    throw new AppError("Not authorized to manage team work", 403);
  }
};

export const reassignWork = async (taskId, body, actor, query = {}, req = null) => {
  ensureReassignmentPermission(actor);
  if (!body.assignedTo) throw new AppError("An employee must be selected", 400);
  const [{ task }, { employee }] = await Promise.all([
    assertTaskInScope(taskId, query, actor),
    ensureEmployeeInScope(body.assignedTo, query, actor),
  ]);
  const previous = idString(task.assignedTo);
  // A warehouse-scoped task can only be reassigned to an employee assigned to that warehouse.
  if (task.warehouse) {
    const employeeWarehouses = await getAssignedWarehouseIds(employee);
    if (!employeeWarehouses?.some((id) => String(id) === String(task.warehouse))) {
      throw new AppError("Selected employee is not assigned to the task's warehouse", 403);
    }
  }
  task.assignedTo = employee._id;
  task.assignedToName = employee.name;
  task.assignedToRole = employee.role;
  task.status = "assigned";
  if (body.note) task.notes = `${task.notes ? `${task.notes}\n` : ""}Reassignment: ${String(body.note).slice(0, 1000)}`;
  task.history.push({ status: "assigned", note: body.note || `Reassigned by ${actor.name}`, actor: actor._id, actorName: actor.name, at: new Date() });
  await task.save();
  await auditLog({
    user: actor,
    action: "team.work.reassign",
    entity: "EmployeeTask",
    entityId: task._id,
    changes: { from: previous, to: idString(employee._id), note: body.note || "" },
    req,
  });
  return task;
};

export const remindWork = async (taskId, actor, query = {}, req = null) => {
  const { task } = await assertTaskInScope(taskId, query, actor);
  if (!task.assignedTo) throw new AppError("Cannot remind an unassigned work item", 409);
  return createNotification({
    user: task.assignedTo,
    title: `Reminder: ${task.title}`,
    message: `Please review ${task.taskNumber || task.title}${task.nextAction ? `: ${task.nextAction}` : "."}`,
    type: "warning",
    relatedId: task._id,
    relatedModel: "EmployeeTask",
    url: taskLink(task),
  }, actor, req);
};

export const addWorkNote = async (taskId, body, actor, query = {}, req = null) => {
  if (!String(body.note || "").trim()) throw new AppError("A note is required", 400);
  const { task } = await assertTaskInScope(taskId, query, actor);
  const note = String(body.note).trim().slice(0, 1000);
  task.notes = `${task.notes ? `${task.notes}\n` : ""}${new Date().toISOString()} ${actor.name}: ${note}`;
  task.history.push({ status: task.status, note, actor: actor._id, actorName: actor.name, at: new Date() });
  await task.save();
  await auditLog({ user: actor, action: "team.work.note", entity: "EmployeeTask", entityId: task._id, changes: { note }, req });
  return task;
};

export const escalateWork = async (taskId, body, actor, query = {}, req = null) => {
  const { task, scope } = await assertTaskInScope(taskId, query, actor);
  const manager = actor.reportsTo
    ? await User.findOne({ _id: actor.reportsTo, status: "active", isBlocked: false }).select("_id").lean()
    : null;
  if (!manager) throw new AppError("Your manager is not configured or active", 409);
  const reason = String(body.note || "").trim();
  task.status = "escalated";
  task.history.push({ status: "escalated", note: reason || `Escalated by ${actor.name}`, actor: actor._id, actorName: actor.name, at: new Date() });
  await task.save();
  await Notification.create({
    user: manager._id,
    title: `Escalated team work: ${task.title}`,
    message: `${task.taskNumber || task.title} was escalated by ${actor.name}.${reason ? ` ${reason}` : ""}`,
    type: "warning",
    relatedId: task._id,
    relatedModel: "EmployeeTask",
    url: taskLink(task),
  });
  await auditLog({ user: actor, action: "team.work.escalate", entity: "EmployeeTask", entityId: task._id, changes: { manager: manager._id, note: reason }, req });
  return task;
};

export const getTeamApprovals = async (query, actor) => {
  const scope = await resolveScope(actor, query);
  if (!scope.warehouseIds.length) return [];
  const requests = await PurchaseRequest.find({
    targetWarehouse: { $in: scope.warehouseIds },
    status: "submitted",
  }).populate("requestedBy", "name role").populate("targetWarehouse", "name code").sort({ createdAt: 1 }).limit(100).lean();
  const now = new Date();
  return requests.map((purchaseRequest) => ({
    _id: purchaseRequest._id,
    kind: "purchase-request",
    title: `Purchase request ${purchaseRequest.requestNumber || ""}`.trim(),
    status: purchaseRequest.status,
    requestedBy: purchaseRequest.requestedBy,
    targetWarehouse: purchaseRequest.targetWarehouse,
    ageHours: Math.max(0, (now - new Date(purchaseRequest.createdAt)) / 3600000),
    link: `/staff/purchase-requests/${purchaseRequest._id}`,
  }));
};

export const approveTeamPurchaseRequest = async (requestId, actor, query = {}, req = null) => {
  if (!mongoose.isValidObjectId(requestId)) throw new AppError("Purchase request not found", 404);
  const scope = await resolveScope(actor, query);
  const purchaseRequest = await PurchaseRequest.findById(requestId).select("targetWarehouse");
  if (!purchaseRequest) throw new AppError("Purchase request not found", 404);
  const warehouse = await Warehouse.findById(purchaseRequest.targetWarehouse).select("company");
  if (!warehouse || (scope.company && idString(warehouse.company) !== idString(scope.company))) {
    throw new AppError("Purchase request is outside your company scope", 403);
  }
  if (!scope.warehouseIds.includes(idString(purchaseRequest.targetWarehouse))) {
    throw new AppError("Purchase request is outside your team scope", 403);
  }
  return approvePurchaseRequest(requestId, actor, req);
};

export default {
  getTeam,
  getMyWork,
  getTeamDetail,
  getTeamStuckWork,
  getOverdueWork,
  getTeamSummary,
  reassignWork,
  remindWork,
  addWorkNote,
  escalateWork,
  getTeamApprovals,
  approveTeamPurchaseRequest,
};
