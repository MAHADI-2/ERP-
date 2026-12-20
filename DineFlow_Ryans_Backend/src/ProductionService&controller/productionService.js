import mongoose from "mongoose";
import Product from "../model/Product.js";
import ProductVariant from "../model/ProductVariant.js";
import ProductBom from "../model/ProductBom.js";
import Inventory from "../model/Inventory.js";
import StockMovement from "../model/StockMovement.js";
import ProductionOrder from "../model/ProductionOrder.js";
import ProductionConsumption from "../model/ProductionConsumption.js";
import Warehouse from "../model/Warehouse.js";
import AppError from "../utils/AppError.js";
import { withTransaction } from "../utils/transaction.js";
import { auditLog } from "../utils/auditLogger.js";
import { assertWarehouseAccess } from "../utils/employeeRegionAccess.js";

const roundMoney = (value) => Math.round((Number(value) + Number.EPSILON) * 100) / 100;

const ensureWarehouseScope = async (user, warehouseId) => {
  if (!warehouseId || !mongoose.isValidObjectId(warehouseId)) throw new AppError("Warehouse is required", 400);
  await assertWarehouseAccess(user, warehouseId);
};

const resolveProductCost = async (productId, variantId) => {
  const product = await Product.findById(productId).lean();
  if (!product) throw new AppError("Product not found", 404);
  if (variantId) {
    const variant = product.variants?.find((v) => String(v._id) === String(variantId));
    if (variant) return { purchaseCost: Number(variant.purchaseCost || 0), price: Number(variant.price || 0) };
  }
  return { purchaseCost: Number(product.purchaseCost || 0), price: Number(product.price || 0) };
};

const getInventoryRowDoc = async (productId, variantId, warehouseId, session) => {
  const query = Inventory.findOne({ product: productId, warehouse: warehouseId, ...(variantId ? { productVariant: variantId } : { productVariant: { $exists: false } }) });
  if (session) query.session(session);
  return query;
};

const createOrUpdateInventoryRow = async ({ productId, variantId, warehouseId, delta, operation, session, employee, employeeName, reason, referenceType, referenceId, referenceNumber, batchNumber, expiryDate, idempotencyKey }) => {
  let inventory = await getInventoryRowDoc(productId, variantId, warehouseId, session);
  let created = false;
  if (!inventory) {
    const [createdDoc] = await Inventory.create([{
      product: productId,
      productVariant: variantId || null,
      warehouse: warehouseId,
      physicalStock: 0,
      reservedStock: 0,
      inTransitStock: 0,
      damagedStock: 0,
      minStockThreshold: 0,
      reorderLevel: 0,
      batches: [],
    }], { session });
    inventory = createdDoc;
    created = true;
  }

  const previous = inventory.physicalStock;
  const newPhysical = previous + delta;
  if (newPhysical < 0) throw new AppError(`Insufficient stock for product ${productId} in warehouse ${warehouseId}`, 409);

  inventory.physicalStock = newPhysical;
  await inventory.save({ session });

  await StockMovement.create([{
    product: productId,
    productVariant: variantId || null,
    warehouse: warehouseId,
    previousQuantity: previous,
    changedQuantity: delta,
    newQuantity: inventory.physicalStock,
    unitCost: null,
    operation,
    referenceType,
    referenceId: referenceId || null,
    idempotencyKey,
    referenceNumber,
    employee: employee || null,
    employeeName: employeeName || null,
    reason,
    batchNumber: batchNumber || null,
    expiryDate: expiryDate || null,
  }], { session });

  return { inventory, created, previous, newQuantity: inventory.physicalStock };
};

export const createBom = async (body, actor, req) => {
  const { product, productVariant, name, version, isActive, outputQuantity, outputUnit, components, notes } = body;
  if (!product || !mongoose.isValidObjectId(product)) throw new AppError("Product is required", 400);
  const existingProduct = await Product.findById(product).lean();
  if (!existingProduct) throw new AppError("Product not found", 404);

  const existingActive = await ProductBom.findOne({ product, productVariant: productVariant || null, isActive: true }).lean();
  if (existingActive) throw new AppError("An active BOM already exists for this product/variant", 409);

  if (!Array.isArray(components) || components.length === 0) throw new AppError("At least one component is required", 400);
  for (const c of components) {
    if (!c.product || !mongoose.isValidObjectId(c.product)) throw new AppError("Each component must reference a valid product", 400);
    if (!c.quantityRequired || c.quantityRequired <= 0) throw new AppError("Component quantity must be greater than zero", 400);
  }

  const bom = await withTransaction(async (session) => {
    const [created] = await ProductBom.create([{
      product,
      productVariant: productVariant || null,
      name: String(name).trim(),
      version: String(version || "1.0").trim(),
      isActive: isActive !== false,
      outputQuantity: Number(outputQuantity) || 1,
      outputUnit: String(outputUnit || "pcs").trim(),
      components: components.map((c) => ({
        product: c.product,
        productVariant: c.productVariant || null,
        name: c.name || "",
        sku: c.sku || "",
        unit: c.unit || "pcs",
        quantityRequired: Number(c.quantityRequired),
        scrapPercentage: Number(c.scrapPercentage || 0),
      })),
      createdBy: actor._id,
      createdByName: actor.name,
      notes: notes || "",
    }], { session });
    return created;
  });

  await auditLog({ user: actor, action: "production.bom.create", entity: "ProductBom", entityId: bom._id, changes: { product, name: bom.name, version: bom.version }, req });
  return bom;
};

export const listBoms = async (q = {}, actor) => {
  const filter = {};
  if (q.product) filter.product = q.product;
  if (q.productVariant) filter.productVariant = q.productVariant;
  if (q.isActive !== undefined) filter.isActive = q.isActive === "true";
  return ProductBom.find(filter).populate("product", "name sku barcode price purchaseCost").populate("components.product", "name sku barcode price purchaseCost").sort({ createdAt: -1 }).lean();
};

export const getBom = async (id) => {
  const bom = await ProductBom.findById(id).populate("product", "name sku barcode").populate("components.product", "name sku barcode").lean();
  if (!bom) throw new AppError("BOM not found", 404);
  return bom;
};

export const createProductionOrder = async (body, actor, req) => {
  const { product, productVariant, bomId, plannedQuantity, sourceWarehouse, destinationWarehouse, plannedStartDate, plannedEndDate, notes, idempotencyKey } = body;
  const bomReference = bomId || body.bom;
  if (!product || !mongoose.isValidObjectId(product)) throw new AppError("Product is required", 400);
  if (!bomReference || !mongoose.isValidObjectId(bomReference)) throw new AppError("BOM is required", 400);
  if (!sourceWarehouse || !destinationWarehouse) throw new AppError("Source and destination warehouses are required", 400);
  if (!plannedQuantity || plannedQuantity <= 0) throw new AppError("Planned quantity must be greater than zero", 400);

  await ensureWarehouseScope(actor, sourceWarehouse);
  await ensureWarehouseScope(actor, destinationWarehouse);

  const bom = await ProductBom.findById(bomReference).lean();
  if (!bom) throw new AppError("BOM not found", 404);
  if (!bom.isActive) throw new AppError("Cannot use an inactive BOM", 409);

  const last = await ProductionOrder.findOne().sort({ createdAt: -1 }).lean();
  const nextNumber = (last ? parseInt(String(last.productionOrderNumber?.replace("PRO-", "") || "0")) : 0) + 1;
  const productionOrderNumber = `PRO-${String(nextNumber).padStart(6, "0")}`;

  const productionOrder = await withTransaction(async (session) => {
    const [created] = await ProductionOrder.create([{
      productionOrderNumber,
      product,
      productVariant: productVariant || null,
      bom: bomId,
      plannedQuantity: Number(plannedQuantity),
      producedQuantity: 0,
      scrappedQuantity: 0,
      status: "draft",
      sourceWarehouse,
      destinationWarehouse,
      plannedStartDate: plannedStartDate || null,
      plannedEndDate: plannedEndDate || null,
      items: bom.components.map((c) => ({
        product: c.product,
        productVariant: c.productVariant || null,
        plannedQuantity: Number(c.quantityRequired) * Number(plannedQuantity),
        producedQuantity: 0,
        scrappedQuantity: 0,
        unitCost: 0,
        totalCost: 0,
      })),
      totalMaterialCost: 0,
      totalProductionCost: 0,
      createdBy: actor._id,
      createdByName: actor.name,
      notes: notes || "",
      idempotencyKey: idempotencyKey || null,
    }], { session });
    return created;
  });

  await auditLog({ user: actor, action: "production.order.create", entity: "ProductionOrder", entityId: productionOrder._id, changes: { productionOrderNumber, product, plannedQuantity }, req });
  return productionOrder;
};

export const listProductionOrders = async (q = {}, actor) => {
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.product) filter.product = q.product;
  if (q.sourceWarehouse) filter.sourceWarehouse = q.sourceWarehouse;
  if (q.destinationWarehouse) filter.destinationWarehouse = q.destinationWarehouse;
  if (q.from || q.to) {
    filter.createdAt = {};
    if (q.from) filter.createdAt.$gte = new Date(q.from);
    if (q.to) filter.createdAt.$lte = new Date(q.to);
  }
  const page = Math.max(parseInt(q.page, 10) || 1, 1);
  const limit = Math.min(parseInt(q.limit, 10) || 20, 100);
  const [items, total] = await Promise.all([
    ProductionOrder.find(filter).populate("product", "name sku barcode").populate("bom", "name version").populate("sourceWarehouse", "name code").populate("destinationWarehouse", "name code").populate("createdBy", "name employeeId").sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).lean(),
    ProductionOrder.countDocuments(filter),
  ]);
  return { items, total, page, pages: Math.ceil(total / limit) };
};

export const getProductionOrder = async (id) => {
  const order = await ProductionOrder.findById(id).populate("product", "name sku barcode price purchaseCost").populate("bom", "name version components").populate("sourceWarehouse", "name code").populate("destinationWarehouse", "name code").populate("createdBy", "name employeeId").populate("completedBy", "name employeeId").lean();
  if (!order) throw new AppError("Production order not found", 404);
  return order;
};

export const reserveMaterials = async (id, actor, req) => {
  const order = await ProductionOrder.findById(id);
  if (!order) throw new AppError("Production order not found", 404);
  if (order.status !== "draft") throw new AppError("Only draft production orders can be reserved for materials", 409);
  await ensureWarehouseScope(actor, order.sourceWarehouse);

  const bom = await ProductBom.findById(order.bom).lean();
  if (!bom || !bom.isActive) throw new AppError("BOM is inactive or missing", 409);

  const now = new Date();
  const updatedOrder = await withTransaction(async (session) => {
    const movements = [];
    const updatedItems = order.items.map((item) => {
      const comp = bom.components.find((c) => String(c.product) === String(item.product));
      const required = Number(comp?.quantityRequired || 0) * Number(order.plannedQuantity);
      movements.push({ product: item.product, variant: item.productVariant, qty: required });
      return {
        ...item,
        plannedQuantity: required,
        producedQuantity: 0,
        scrappedQuantity: 0,
        unitCost: 0,
        totalCost: 0,
      };
    });

    for (const m of movements) {
      const inventory = await getInventoryRowDoc(m.product, m.variant, order.sourceWarehouse, session);
      if (!inventory || inventory.physicalStock < m.qty) {
        throw new AppError(`Insufficient stock for ${m.product} in source warehouse`, 409);
      }
    }

    for (const m of movements) {
      const inventory = await Inventory.findOne({ product: m.product, warehouse: order.sourceWarehouse, ...(m.variant ? { productVariant: m.variant } : { productVariant: { $exists: false } }) }).session(session);
      const previous = inventory.physicalStock;
      inventory.physicalStock = previous - m.qty;
      await inventory.save({ session });
      await StockMovement.create([{
        product: m.product,
        productVariant: m.variant || null,
        warehouse: order.sourceWarehouse,
        previousQuantity: previous,
        changedQuantity: -m.qty,
        newQuantity: inventory.physicalStock,
        operation: "production-consume",
        referenceType: "production-order",
        referenceId: order._id,
        idempotencyKey: null,
        referenceNumber: order.productionOrderNumber,
        employee: actor._id,
        employeeName: actor.name,
        reason: `Material reservation for production order ${order.productionOrderNumber}`,
      }], { session });
    }

    order.status = "material-reserved";
    order.items = updatedItems;
    await order.save({ session });
    return order;
  });

  await auditLog({ user: actor, action: "production.materials.reserved", entity: "ProductionOrder", entityId: order._id, changes: { status: "material-reserved", productionOrderNumber: order.productionOrderNumber }, req });
  return updatedOrder;
};

export const consumeMaterials = async (id, body, actor, req) => {
  const { consumptions, idempotencyKey } = body;
  if (!Array.isArray(consumptions) || consumptions.length === 0) throw new AppError("At least one consumption record is required", 400);

  const order = await ProductionOrder.findById(id);
  if (!order) throw new AppError("Production order not found", 404);
  if (order.status !== "material-reserved" && order.status !== "in-progress") throw new AppError("Materials must be reserved before consumption", 409);
  await ensureWarehouseScope(actor, order.sourceWarehouse);

  const now = new Date();
  const updatedOrder = await withTransaction(async (session) => {
    let totalMaterialCost = 0;
    for (const c of consumptions) {
      if (!c.product || !mongoose.isValidObjectId(c.product)) throw new AppError("Each consumption must reference a product", 400);
      if (!c.quantity || c.quantity <= 0) throw new AppError("Consumption quantity must be greater than zero", 400);
      const { purchaseCost } = await resolveProductCost(c.product, c.productVariant || null);
      const unitCost = Number(purchaseCost || 0);
      const totalCost = roundMoney(unitCost * Number(c.quantity));
      totalMaterialCost = roundMoney(totalMaterialCost + totalCost);

      await createOrUpdateInventoryRow({
        productId: c.product,
        variantId: c.productVariant || null,
        warehouseId: order.sourceWarehouse,
        delta: -Number(c.quantity),
        operation: c.scrap ? "production-scrap" : "production-consume",
        session,
        employee: actor._id,
        employeeName: actor.name,
        reason: c.reason || `Consumed for production order ${order.productionOrderNumber}`,
        referenceType: "production-order",
        referenceId: order._id,
        referenceNumber: order.productionOrderNumber,
        batchNumber: c.batchNumber || null,
        expiryDate: c.expiryDate || null,
        idempotencyKey,
      });

      await ProductionConsumption.create([{
        productionOrder: order._id,
        product: c.product,
        productVariant: c.productVariant || null,
        warehouse: order.sourceWarehouse,
        quantity: Number(c.quantity),
        unitCost,
        totalCost,
        operation: c.scrap ? "scrap" : "consume",
        batchNumber: c.batchNumber || null,
        expiryDate: c.expiryDate || null,
        recordedBy: actor._id,
        recordedByName: actor.name,
        notes: c.reason || null,
        idempotencyKey,
        referenceNumber: order.productionOrderNumber,
      }], { session });

      const item = order.items.find((i) => String(i.product) === String(c.product));
      if (item) {
        item.scrappedQuantity = Number(item.scrappedQuantity || 0) + (c.scrap ? Number(c.quantity) : 0);
      }
    }
    order.totalMaterialCost = roundMoney(totalMaterialCost);
    if (order.status !== "in-progress") {
      order.status = "in-progress";
      order.actualStartDate = now;
    }
    await order.save({ session });
    return order;
  });

  await auditLog({ user: actor, action: "production.materials.consumed", entity: "ProductionOrder", entityId: order._id, changes: { productionOrderNumber: order.productionOrderNumber, totalMaterialCost: updatedOrder.totalMaterialCost }, req });
  return updatedOrder;
};

export const completeProduction = async (id, body, actor, req) => {
  const { producedQuantity, scrappedQuantity, idempotencyKey } = body;
  if (!producedQuantity || producedQuantity <= 0) throw new AppError("Produced quantity must be greater than zero", 400);

  const order = await ProductionOrder.findById(id);
  if (!order) throw new AppError("Production order not found", 404);
  if (order.status !== "in-progress") throw new AppError("Only in-progress production orders can be completed", 409);
  await ensureWarehouseScope(actor, order.destinationWarehouse);

  const product = await Product.findById(order.product).lean();
  if (!product) throw new AppError("Product not found", 404);
  const { purchaseCost } = await resolveProductCost(order.product, order.productVariant || null);

  const completedOrder = await withTransaction(async (session) => {
    const producedQty = Number(producedQuantity);
    const scrapQty = Number(scrappedQuantity || 0);

    await createOrUpdateInventoryRow({
      productId: order.product,
      variantId: order.productVariant || null,
      warehouseId: order.destinationWarehouse,
      delta: producedQty,
      operation: "production-produce",
      session,
      employee: actor._id,
      employeeName: actor.name,
      reason: `Finished goods produced from production order ${order.productionOrderNumber}`,
      referenceType: "production-order",
      referenceId: order._id,
      referenceNumber: order.productionOrderNumber,
      idempotencyKey,
    });

    order.status = "completed";
    order.producedQuantity = producedQty;
    order.scrappedQuantity = scrapQty;
    order.actualEndDate = new Date();
    order.completedBy = actor._id;
    order.completedByName = actor.name;
    const unitCost = Number(purchaseCost || 0);
    order.totalProductionCost = roundMoney(order.totalMaterialCost + (unitCost * producedQty));
    order.items.forEach((item) => {
      item.producedQuantity = producedQty;
      item.scrappedQuantity = scrapQty;
      item.unitCost = unitCost;
      item.totalCost = roundMoney(unitCost * producedQty);
    });
    await order.save({ session });
    return order;
  });

  await auditLog({ user: actor, action: "production.order.complete", entity: "ProductionOrder", entityId: order._id, changes: { status: "completed", producedQuantity, scrappedQuantity, productionOrderNumber: order.productionOrderNumber }, req });
  return completedOrder;
};

export const cancelProductionOrder = async (id, actor, req) => {
  const order = await ProductionOrder.findById(id);
  if (!order) throw new AppError("Production order not found", 404);
  if (!["draft", "material-reserved", "in-progress"].includes(order.status)) throw new AppError("Only draft/reserved/in-progress orders can be cancelled", 409);
  await ensureWarehouseScope(actor, order.sourceWarehouse);

  const cancelled = await withTransaction(async (session) => {
    order.status = "cancelled";
    await order.save({ session });
    return order;
  });

  await auditLog({ user: actor, action: "production.order.cancel", entity: "ProductionOrder", entityId: order._id, changes: { status: "cancelled", productionOrderNumber: order.productionOrderNumber }, req });
  return cancelled;
};

export const productionAnalytics = async (q = {}, actor) => {
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.from || q.to) {
    filter.createdAt = {};
    if (q.from) filter.createdAt.$gte = new Date(q.from);
    if (q.to) filter.createdAt.$lte = new Date(q.to);
  }
  const [
    totalOrders,
    completedOrders,
    inProgressOrders,
    totalProduced,
    totalScrapped,
    totalMaterialCost,
  ] = await Promise.all([
    ProductionOrder.countDocuments(filter),
    ProductionOrder.countDocuments({ ...filter, status: "completed" }),
    ProductionOrder.countDocuments({ ...filter, status: "in-progress" }),
    ProductionOrder.aggregate([{ $match: { ...filter, status: "completed" } }, { $group: { _id: null, total: { $sum: "$producedQuantity" } } }]),
    ProductionOrder.aggregate([{ $match: { ...filter, status: "completed" } }, { $group: { _id: null, total: { $sum: "$scrappedQuantity" } } }]),
    ProductionOrder.aggregate([{ $match: { ...filter, status: "completed" } }, { $group: { _id: null, total: { $sum: "$totalMaterialCost" } } }]),
  ]);
  return {
    totalOrders,
    completedOrders,
    inProgressOrders,
    totalProduced: totalProduced[0]?.total || 0,
    totalScrapped: totalScrapped[0]?.total || 0,
    totalMaterialCost: totalMaterialCost[0]?.total || 0,
  };
};
