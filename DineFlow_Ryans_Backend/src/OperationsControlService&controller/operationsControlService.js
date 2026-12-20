import mongoose from "mongoose";
import EmployeeTask from "../model/EmployeeTask.js";
import Order from "../model/Order.js";
import Shipment from "../model/Shipment.js";
import User from "../model/User.js";
import Warehouse from "../model/Warehouse.js";
import Division from "../model/Division.js";
import District from "../model/District.js";
import Company from "../model/Company.js";
import PickingInstruction from "../model/PickingInstruction.js";
import AppError from "../utils/AppError.js";
import { assertManagedEmployee } from "../utils/employeeHierarchy.js";
import { getAssignedWarehouseIds, assertWarehouseAccess } from "../utils/employeeRegionAccess.js";
import { normalizeRole } from "../utils/employeeRoles.js";
import * as orderService from "../OrderService&controller/orderService.js";
import * as taskService from "../EmployeeTaskService&controller/employeeTaskService.js";
import * as courierService from "../CourierService&controller/courierService.js";

const OPEN_TASK_STATUSES = ["pending", "assigned", "accepted", "in_progress", "in-progress", "blocked", "escalated", "done", "submitted", "returned-for-rework"];

const requireId = (id, label) => {
  if (!mongoose.isValidObjectId(String(id || ""))) throw new AppError(`${label} ID is invalid`, 400);
};

const normalizeAddress = (value) => String(value || "").trim().toLowerCase();

const escapeRegExp = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const exactPattern = (value) =>
  new RegExp(`^${escapeRegExp(value)}$`, "i");

let companyCountryCodeCache = new Map();

const getCompanyCountryCode = async (companyId) => {
  if (!companyId || !mongoose.isValidObjectId(String(companyId))) return null;
  if (companyCountryCodeCache.has(String(companyId))) return companyCountryCodeCache.get(String(companyId));
  const company = await Company.findById(companyId).select("country countryCode countryId").lean();
  const code = company ? (company.countryCode || company.country || null) : null;
  companyCountryCodeCache.set(String(companyId), code);
  return code;
};

// Resolve the order's shipping address into configured Division/District documents
// so address-to-warehouse matching uses the administrative hierarchy (and supports
// international geography) instead of raw Bangladesh-specific string comparison.
const resolveAddressRegion = async (shippingAddress) => {
  const divisionName = normalizeAddress(shippingAddress?.division || shippingAddress?.city);
  const districtName = normalizeAddress(shippingAddress?.district);
  let division = null;
  let district = null;
  if (divisionName) {
    division = await Division.findOne({ name: exactPattern(divisionName), isActive: true }).select("_id name").lean();
  }
  if (districtName && division) {
    district = await District.findOne({ name: exactPattern(districtName), division: division._id, isActive: true }).select("_id name division").lean();
  }
  return { division, district };
};

const assertOrderRegionMatchesWarehouse = async (order, warehouse, actor) => {
  const address = order.shippingAddress || {};
  const companyCountryCode = actor.company ? await getCompanyCountryCode(actor.company) : null;

  // Prevent cross-country assignment: the warehouse must operate in the company's
  // configured country when a country is configured on both sides.
  if (companyCountryCode && warehouse.countryCode) {
    if (String(warehouse.countryCode).toUpperCase() !== String(companyCountryCode).toUpperCase()) {
      throw new AppError("Warehouse is outside your company's operating country", 403);
    }
  }
  if (companyCountryCode && warehouse.country && !warehouse.countryCode) {
    if (String(warehouse.country).trim().toLowerCase() !== String(companyCountryCode).trim().toLowerCase()) {
      throw new AppError("Warehouse is outside your company's operating country", 403);
    }
  }

  const region = await resolveAddressRegion(address);
  const warehouseDivisionId = warehouse.division?._id ?? warehouse.division;
  const warehouseDistrictId = warehouse.district?._id ?? warehouse.district;

  // When the address resolves to configured divisions/districts, require an exact
  // administrative-hierarchy match against the warehouse.
  if (region.division && warehouseDivisionId) {
    if (String(region.division._id) !== String(warehouseDivisionId)) {
      throw new AppError("Order address is outside the selected warehouse division", 403);
    }
  }
  if (region.district && warehouseDistrictId) {
    if (String(region.district._id) !== String(warehouseDistrictId)) {
      throw new AppError("Order address is outside the selected warehouse district", 403);
    }
  }

  // Backward-compatible fallback: when no configured division/district can be
  // resolved, fall back to case-insensitive name comparison.
  if (!region.division && !region.district) {
    const district = normalizeAddress(address.district || address.city);
    const division = normalizeAddress(address.division);
    const warehouseDistrictName = normalizeAddress(warehouse.district?.name);
    const warehouseDivisionName = normalizeAddress(warehouse.division?.name);
    const matchesDistrict = district && warehouseDistrictName && district === warehouseDistrictName &&
      (!division || !warehouseDivisionName || division === warehouseDivisionName);
    const matchesDivision = division && warehouseDivisionName && division === warehouseDivisionName && !warehouseDistrictName;
    if ((district || division) && !matchesDistrict && !matchesDivision) {
      throw new AppError("Unassigned order address is outside the selected warehouse region", 403);
    }
  }
};

const requireEmployee = async (employeeId, role, actor, warehouseId) => {
  requireId(employeeId, "Employee");
  const employee = await User.findById(employeeId);
  if (!employee || !employee.isEmployee() || employee.status !== "active" || employee.isBlocked) {
    throw new AppError("Selected employee is not active", 400);
  }
  if (normalizeRole(employee.role) !== role) {
    throw new AppError(`Selected employee must be a ${role}`, 400);
  }
  if (normalizeRole(actor.role) !== "admin") await assertManagedEmployee(actor, employee._id);
  const employeeWarehouses = await getAssignedWarehouseIds(employee);
  if (!employeeWarehouses?.some((id) => String(id) === String(warehouseId))) {
    throw new AppError("Selected employee is not assigned to the chosen warehouse", 403);
  }
  return employee;
};

const getWarehouse = async (warehouseId, actor) => {
  requireId(warehouseId, "Warehouse");
  const warehouse = await Warehouse.findById(warehouseId)
    .select("name company branch district division isActive manager country countryCode countryId")
    .populate("district", "name")
    .populate("division", "name");
  if (!warehouse || !warehouse.isActive) throw new AppError("Active warehouse not found", 404);
  await assertWarehouseAccess(actor, warehouse._id);
  if (actor.company && String(warehouse.company) !== String(actor.company)) {
    throw new AppError("Warehouse is outside your company scope", 403);
  }
  return warehouse;
};

const resolveWarehouseManager = async (warehouse) => {
  if (!warehouse.manager) throw new AppError("No warehouse manager is assigned to this warehouse", 400);
  const manager = await User.findById(warehouse.manager).select("name role company branch status isBlocked");
  if (!manager || !manager.isEmployee() || manager.status !== "active" || manager.isBlocked) {
    throw new AppError("The assigned warehouse manager is not an active employee", 400);
  }
  if (normalizeRole(manager.role) !== "warehouse-manager") {
    throw new AppError("The assigned warehouse manager must be a warehouse manager", 400);
  }
  return manager;
};

const createFulfillmentTask = async ({ order, warehouse, manager }, actor, req) => {
  return taskService.createTask({
    title: `Fulfill order ${order.orderNumber}`,
    description: "Receive the routed order and delegate picking, packing, stock verification, and preparation tasks to warehouse operators.",
    taskType: "order-fulfillment",
    assignedTo: manager._id,
    assignedToRole: manager.role,
    company: order.company || actor.company,
    branch: warehouse.branch,
    warehouse: warehouse._id,
    relatedEntity: "Order",
    relatedEntityId: order._id,
    relatedEntityNumber: order.orderNumber,
    priority: "high",
    requiresApproval: false,
    skipManagedCheck: true,
  }, actor, req);
};

const assignOrder = async ({ orderId, warehouseId }, actor, req) => {
  requireId(orderId, "Order");
  const warehouse = await getWarehouse(warehouseId, actor);
  const manager = await resolveWarehouseManager(warehouse);
  const order = await Order.findById(orderId).select("orderNumber company warehouse orderStatus shippingAddress");
  if (!order) throw new AppError("Order not found", 404);
  if (order.warehouse) throw new AppError(`Order ${order.orderNumber} is already assigned`, 409);
  if (actor.company && String(order.company || "") !== String(actor.company)) {
    throw new AppError("Order is outside your company scope", 403);
  }
  await assertOrderRegionMatchesWarehouse(order, warehouse, actor);
  const existingTask = await EmployeeTask.exists({
    relatedEntity: "Order",
    relatedEntityId: order._id,
    status: { $in: OPEN_TASK_STATUSES },
  });
  if (existingTask) throw new AppError(`Order ${order.orderNumber} already has open work`, 409);

  const assignedOrder = await orderService.assignUnassignedOrderWarehouse(order._id, warehouse._id, actor, req);
  const task = await createFulfillmentTask({ order: assignedOrder, warehouse, manager }, actor, req);
  return { order: assignedOrder, task };
};

export const assignUnassignedOrder = async (body, actor, req = null) =>
  assignOrder(body, actor, req);

export const bulkAssignUnassignedOrders = async ({ orderIds, warehouseId }, actor, req = null) => {
  if (!Array.isArray(orderIds) || orderIds.length === 0 || orderIds.length > 100) {
    throw new AppError("Provide between 1 and 100 order IDs", 400);
  }
  const uniqueIds = [...new Set(orderIds.map(String))];
  if (uniqueIds.length !== orderIds.length) throw new AppError("Duplicate order IDs are not allowed", 400);
  uniqueIds.forEach((id) => requireId(id, "Order"));
  const warehouse = await getWarehouse(warehouseId, actor);
  const manager = await resolveWarehouseManager(warehouse);
  const orders = await Order.find({ _id: { $in: uniqueIds } })
    .select("orderNumber company warehouse orderStatus shippingAddress")
    .lean();
  if (orders.length !== uniqueIds.length) throw new AppError("One or more orders were not found", 404);
  for (const order of orders) {
    if (order.warehouse) throw new AppError(`Order ${order.orderNumber} is already assigned`, 409);
    if (actor.company && String(order.company || "") !== String(actor.company)) {
      throw new AppError(`Order ${order.orderNumber} is outside your company scope`, 403);
    }
    await assertOrderRegionMatchesWarehouse(order, warehouse, actor);
    if (!["pending", "confirmed", "processing", "picking"].includes(order.orderStatus)) {
      throw new AppError(`Order ${order.orderNumber} cannot be assigned in its current state`, 409);
    }
    if (await EmployeeTask.exists({
      relatedEntity: "Order",
      relatedEntityId: order._id,
      status: { $in: OPEN_TASK_STATUSES },
    })) {
      throw new AppError(`Order ${order.orderNumber} already has open work`, 409);
    }
  }
  const results = [];
  for (const orderId of uniqueIds) {
    const orderDoc = await Order.findById(orderId).select("orderNumber company warehouse orderStatus shippingAddress");
    results.push(await assignOrder({ orderId: orderDoc._id, warehouseId: warehouse._id }, actor, req));
  }
  return { items: results, total: results.length };
};

export const delegateWarehouseWork = async ({ parentTaskId, operatorId, title, description, taskType, priority, dueDate, notes }, actor, req = null) => {
  requireId(parentTaskId, "Parent task");
  requireId(operatorId, "Operator");

  const parentTask = await EmployeeTask.findById(parentTaskId)
    .select("taskNumber title taskType status assignedTo assignedToName company branch warehouse relatedEntity relatedEntityId relatedEntityNumber")
    .lean();
  if (!parentTask) throw new AppError("Parent task not found", 404);
  if (parentTask.taskType !== "order-fulfillment") {
    throw new AppError("Only order fulfillment tasks can be delegated to warehouse operators", 400);
  }
  if (["submitted", "approved", "returned-for-rework", "closed", "completed", "done", "cancelled"].includes(parentTask.status)) {
    throw new AppError("A fulfilled or completed parent task cannot receive new child work", 409);
  }
  const isGlobal = normalizeRole(actor.role) === "admin";
  if (!isGlobal) {
    if (String(parentTask.assignedTo || "") !== String(actor._id)) {
      throw new AppError("Only the warehouse manager assigned the fulfillment task can delegate it", 403);
    }
  }
  if (actor.company && String(parentTask.company || "") !== String(actor.company)) {
    throw new AppError("Task is outside your company scope", 403);
  }

  const operator = await requireEmployee(operatorId, "warehouse-operator", actor, parentTask.warehouse);
  if (!title) throw new AppError("Task title is required", 400);
  if (!taskType) throw new AppError("Task type is required", 400);

  const task = await taskService.createTask({
    title,
    description: description || "",
    taskType,
    assignedTo: operator._id,
    assignedToRole: operator.role,
    company: parentTask.company || actor.company,
    branch: parentTask.branch,
    warehouse: parentTask.warehouse,
    parentTask: parentTask._id,
    relatedEntity: parentTask.relatedEntity,
    relatedEntityId: parentTask.relatedEntityId,
    relatedEntityNumber: parentTask.relatedEntityNumber,
    priority: priority || "medium",
    dueDate: dueDate ? new Date(dueDate) : null,
    notes: notes || "",
  }, actor, req);

  if (["order-picking", "order-packing", "pick-pack"].includes(taskType)) {
    const order = await Order.findById(parentTask.relatedEntityId).select("orderNumber company warehouse items");
    if (order && String(order.warehouse || "") === String(parentTask.warehouse || "")) {
      const existingInstruction = await PickingInstruction.findOne({ order: order._id });
      if (!existingInstruction) {
        await PickingInstruction.create({
          company: parentTask.company || order.company || undefined,
          order: order._id,
          orderNumber: order.orderNumber,
          warehouse: parentTask.warehouse,
          warehouseName: (await Warehouse.findById(parentTask.warehouse).select("name"))?.name || "",
          status: "pending",
          assignedTo: operator._id,
          assignedToName: operator.name,
          items: (order.items || []).map((item) => ({
            product: item.product,
            productVariant: item.productVariant || null,
            name: item.name || "",
            sku: item.sku || item.model || "",
            quantityOrdered: Math.max(Number(item.qty) || 1, 1),
            quantityPicked: 0,
            quantityPacked: 0,
            status: "pending",
          })),
        });
      } else if (!existingInstruction.assignedTo) {
        existingInstruction.assignedTo = operator._id;
        existingInstruction.assignedToName = operator.name;
        await existingInstruction.save();
      }
    }
  }

  return { parentTask, task };
};

export const bulkDelegateWarehouseWork = async ({ parentTaskIds, operatorId, taskType, priority, dueDate }, actor, req = null) => {
  if (!Array.isArray(parentTaskIds) || parentTaskIds.length === 0 || parentTaskIds.length > 200) {
    throw new AppError("Provide between 1 and 200 fulfillment tasks", 400);
  }
  if (!["order-picking", "order-packing"].includes(taskType)) {
    throw new AppError("Bulk stage must be order-picking or order-packing", 400);
  }
  requireId(operatorId, "Operator");

  const results = [];
  for (const parentTaskId of [...new Set(parentTaskIds.map(String))]) {
    const parentTask = await EmployeeTask.findById(parentTaskId)
      .select("taskNumber title taskType status relatedEntityNumber")
      .lean();
    if (!parentTask) throw new AppError(`Fulfillment task ${parentTaskId} was not found`, 404);
    if (await EmployeeTask.exists({
      parentTask: parentTaskId,
      taskType,
      status: { $nin: ["cancelled", "closed", "completed", "done", "rejected"] },
    })) {
      results.push({ taskId: parentTaskId, skipped: true, reason: `${taskType} work is already assigned` });
      continue;
    }
    if (taskType === "order-packing") {
      const instruction = await PickingInstruction.findOne({
        order: parentTask.relatedEntityId,
        status: "picked",
      });
      if (!instruction) {
        results.push({ taskId: parentTaskId, skipped: true, reason: "All items must be picked before packing" });
        continue;
      }
    }
    const label = taskType === "order-picking" ? "Pick" : "Pack";
    const task = await delegateWarehouseWork({
      parentTaskId,
      operatorId,
      title: `${label} order ${parentTask.relatedEntityNumber || parentTask.taskNumber}`,
      description: taskType === "order-picking"
        ? "Pick all ordered units, scan their barcode/SKU, and report shortages."
        : "Pack all picked units, scan their barcode/SKU, and prepare the parcel.",
      taskType,
      priority: priority || "high",
      dueDate,
      notes: "Bulk warehouse delegation",
    }, actor, req);
    results.push({ taskId: parentTaskId, skipped: false, childTask: task.task });
  }
  return { items: results, total: results.length };
};

export const assignShipmentToCoordinator = async ({ shipmentId, coordinatorId }, actor, req = null) => {
  requireId(shipmentId, "Shipment");
  const shipment = await Shipment.findById(shipmentId).select("shipmentNumber order warehouse status");
  if (!shipment) throw new AppError("Shipment not found", 404);
  if (!shipment.warehouse) throw new AppError("Shipment has no warehouse scope", 403);
  await assertWarehouseAccess(actor, shipment.warehouse);
  if (shipment.status !== "booked") throw new AppError("Only shipments awaiting dispatch can be assigned", 409);
  const coordinator = await requireEmployee(coordinatorId, "delivery-coordinator", actor, shipment.warehouse);
  const existingTask = await EmployeeTask.exists({
    relatedEntity: "Shipment",
    relatedEntityId: shipment._id,
    status: { $in: OPEN_TASK_STATUSES },
  });
  if (existingTask) throw new AppError("Shipment already has open dispatch work", 409);
  const warehouse = await Warehouse.findById(shipment.warehouse).select("branch company");
  const task = await taskService.createTask({
    title: `Dispatch shipment ${shipment.shipmentNumber}`,
    description: "Prepare and dispatch the shipment.",
    taskType: "shipment-assignment",
    assignedTo: coordinator._id,
    company: warehouse.company,
    branch: warehouse.branch,
    warehouse: shipment.warehouse,
    relatedEntity: "Shipment",
    relatedEntityId: shipment._id,
    relatedEntityNumber: shipment.shipmentNumber,
    priority: "high",
  }, actor, req);
  return task;
};

export const decideFailedDelivery = async (shipmentId, body, actor, req = null) => {
  requireId(shipmentId, "Shipment");
  return courierService.decideFailedDelivery(shipmentId, body, actor, req);
};
