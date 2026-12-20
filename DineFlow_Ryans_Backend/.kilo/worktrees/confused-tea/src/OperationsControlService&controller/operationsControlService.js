import mongoose from "mongoose";
import EmployeeTask from "../model/EmployeeTask.js";
import Order from "../model/Order.js";
import Shipment from "../model/Shipment.js";
import User from "../model/User.js";
import Warehouse from "../model/Warehouse.js";
import AppError from "../utils/AppError.js";
import { assertManagedEmployee } from "../utils/employeeHierarchy.js";
import { getAssignedWarehouseIds, assertWarehouseAccess } from "../utils/employeeRegionAccess.js";
import { normalizeRole } from "../utils/employeeRoles.js";
import * as orderService from "../OrderService&controller/orderService.js";
import * as taskService from "../EmployeeTaskService&controller/employeeTaskService.js";
import * as courierService from "../CourierService&controller/courierService.js";

const OPEN_TASK_STATUSES = ["pending", "assigned", "accepted", "in_progress", "in-progress", "blocked", "escalated"];

const requireId = (id, label) => {
  if (!mongoose.isValidObjectId(String(id || ""))) throw new AppError(`${label} ID is invalid`, 400);
};

const normalizeAddress = (value) => String(value || "").trim().toLowerCase();

const assertOrderAddressMatchesWarehouse = (order, warehouse) => {
  const district = normalizeAddress(order.shippingAddress?.district || order.shippingAddress?.city);
  const division = normalizeAddress(order.shippingAddress?.division);
  const warehouseDistrict = normalizeAddress(warehouse.district?.name);
  const warehouseDivision = normalizeAddress(warehouse.division?.name);
  const matchesDistrict = district && warehouseDistrict && district === warehouseDistrict &&
    (!division || !warehouseDivision || division === warehouseDivision);
  const matchesDivision = division && warehouseDivision && division === warehouseDivision && !warehouseDistrict;
  if ((district || division) && !matchesDistrict && !matchesDivision) {
    throw new AppError("Unassigned order address is outside the selected warehouse region", 403);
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
    .select("name company branch district division isActive")
    .populate("district", "name")
    .populate("division", "name");
  if (!warehouse || !warehouse.isActive) throw new AppError("Active warehouse not found", 404);
  await assertWarehouseAccess(actor, warehouse._id);
  if (actor.company && String(warehouse.company) !== String(actor.company)) {
    throw new AppError("Warehouse is outside your company scope", 403);
  }
  return warehouse;
};

const assignOrder = async ({ orderId, warehouseId, operatorId }, actor, req) => {
  requireId(orderId, "Order");
  const warehouse = await getWarehouse(warehouseId, actor);
  const operator = await requireEmployee(operatorId, "warehouse-operator", actor, warehouse._id);
  const order = await Order.findById(orderId).select("orderNumber company warehouse orderStatus shippingAddress");
  if (!order) throw new AppError("Order not found", 404);
  if (order.warehouse) throw new AppError(`Order ${order.orderNumber} is already assigned`, 409);
  if (actor.company && String(order.company || "") !== String(actor.company)) {
    throw new AppError("Order is outside your company scope", 403);
  }
  if (normalizeRole(actor.role) !== "admin") assertOrderAddressMatchesWarehouse(order, warehouse);
  const existingTask = await EmployeeTask.exists({
    relatedEntity: "Order",
    relatedEntityId: order._id,
    status: { $in: OPEN_TASK_STATUSES },
  });
  if (existingTask) throw new AppError(`Order ${order.orderNumber} already has open work`, 409);

  const assignedOrder = await orderService.assignUnassignedOrderWarehouse(order._id, warehouse._id, actor, req);
  try {
    const task = await taskService.createTask({
      title: `Pick and pack order ${assignedOrder.orderNumber}`,
      description: "Fulfill the order from the assigned warehouse.",
      taskType: "order-picking",
      assignedTo: operator._id,
      company: assignedOrder.company || actor.company,
      branch: warehouse.branch,
      warehouse: warehouse._id,
      relatedEntity: "Order",
      relatedEntityId: assignedOrder._id,
      relatedEntityNumber: assignedOrder.orderNumber,
      priority: "high",
    }, actor, req);
    return { order: assignedOrder, task };
  } catch (error) {
    const rollback = await Order.updateOne(
      { _id: assignedOrder._id, warehouse: warehouse._id },
      { $set: { warehouse: null } }
    );
    if (!rollback.matchedCount) {
      throw new AppError(`Work assignment failed and order ${assignedOrder.orderNumber} could not be returned to unassigned state`, 500);
    }
    throw error;
  }
};

export const assignUnassignedOrder = async (body, actor, req = null) =>
  assignOrder(body, actor, req);

export const bulkAssignUnassignedOrders = async ({ orderIds, warehouseId, operatorId }, actor, req = null) => {
  if (!Array.isArray(orderIds) || orderIds.length === 0 || orderIds.length > 100) {
    throw new AppError("Provide between 1 and 100 order IDs", 400);
  }
  const uniqueIds = [...new Set(orderIds.map(String))];
  if (uniqueIds.length !== orderIds.length) throw new AppError("Duplicate order IDs are not allowed", 400);
  uniqueIds.forEach((id) => requireId(id, "Order"));
  const warehouse = await getWarehouse(warehouseId, actor);
  const operator = await requireEmployee(operatorId, "warehouse-operator", actor, warehouse._id);
  const orders = await Order.find({ _id: { $in: uniqueIds } })
    .select("orderNumber company warehouse orderStatus shippingAddress")
    .lean();
  if (orders.length !== uniqueIds.length) throw new AppError("One or more orders were not found", 404);
  for (const order of orders) {
    if (order.warehouse) throw new AppError(`Order ${order.orderNumber} is already assigned`, 409);
    if (actor.company && String(order.company || "") !== String(actor.company)) {
      throw new AppError(`Order ${order.orderNumber} is outside your company scope`, 403);
    }
    if (normalizeRole(actor.role) !== "admin") assertOrderAddressMatchesWarehouse(order, warehouse);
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
    results.push(await assignOrder({ orderId, warehouseId: warehouse._id, operatorId: operator._id }, actor, req));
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
