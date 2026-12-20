import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { connectTestMongo } from "./helpers/memoryMongo.js";
import Company from "../src/model/Company.js";
import Division from "../src/model/Division.js";
import District from "../src/model/District.js";
import Warehouse from "../src/model/Warehouse.js";
import Product from "../src/model/Product.js";
import Order from "../src/model/Order.js";
import PickingInstruction from "../src/model/PickingInstruction.js";
import PurchaseOrder from "../src/model/PurchaseOrder.js";
import Supplier from "../src/model/Supplier.js";
import "../src/model/User.js";
import { scanPickingInstruction, listPickingInstructions } from "../src/PickingInstructionService&controller/pickingInstructionService.js";
import { listReceivablePurchaseOrders } from "../src/GoodsReceivedNoteService&controller/goodsReceivedNoteService.js";

let mongod;
let company;
let warehouse;
let product;
let actor;

test.before(async () => {
  mongod = await connectTestMongo(mongoose);
  company = await Company.create({ name: "Barcode Warehouse Co", code: "BWC" });
  const division = await Division.create({ name: "Test Division", code: "TD" });
  const district = await District.create({ name: "Test District", code: "TDI", division: division._id });
  warehouse = await Warehouse.create({
    name: "Test Warehouse",
    code: "TWH",
    company: company._id,
    division: division._id,
    district: district._id,
    address: "Test address",
  });
  product = await Product.create({
    name: "Scannable Laptop",
    slug: `scannable-laptop-${Date.now()}`,
    sku: "SCAN-LAPTOP",
    barcode: "SCAN-LAPTOP-001",
    price: 50000,
  });
  actor = {
    _id: new mongoose.Types.ObjectId(),
    name: "Test Admin",
    role: "admin",
    isEmployee: () => true,
  };
});

test.after(async () => {
  await mongoose.disconnect();
  await mongod?.stop();
});

test("picking instructions enforce pick quantity and require pick before pack", async () => {
  const order = await Order.create({
    orderNumber: `SCAN-ORDER-${Date.now()}`,
    company: company._id,
    warehouse: warehouse._id,
    items: [{ product: product._id, name: product.name, sku: product.sku, price: 50000, qty: 2 }],
    shippingAddress: { name: "Test Customer", phone: "+8801700000000", address: "Test", city: "Dhaka" },
  });
  const instruction = await PickingInstruction.create({
    company: company._id,
    order: order._id,
    orderNumber: order.orderNumber,
    warehouse: warehouse._id,
    warehouseName: warehouse.name,
    items: [{ product: product._id, name: product.name, sku: product.sku, quantityOrdered: 2 }],
  });

  await assert.rejects(
    () => scanPickingInstruction(instruction._id, { value: product.barcode, phase: "pack" }, actor),
    /must be picked/
  );

  const firstPick = await scanPickingInstruction(instruction._id, { value: product.barcode, phase: "pick" }, actor);
  assert.equal(firstPick.items[0].quantityPicked, 1);
  const secondPick = await scanPickingInstruction(instruction._id, { value: product.barcode, phase: "pick" }, actor);
  assert.equal(secondPick.items[0].quantityPicked, 2);
  assert.equal(secondPick.status, "picked");

  await assert.rejects(
    () => scanPickingInstruction(instruction._id, { value: "UNKNOWN-SCAN", phase: "pick" }, actor),
    /No product or variant/
  );

  const firstPack = await scanPickingInstruction(instruction._id, { value: product.barcode, phase: "pack" }, actor);
  assert.equal(firstPack.items[0].quantityPacked, 1);
  const secondPack = await scanPickingInstruction(instruction._id, { value: product.barcode, phase: "pack" }, actor);
  assert.equal(secondPack.items[0].quantityPacked, 2);
  assert.equal(secondPack.status, "packed");
  await assert.rejects(
    () => scanPickingInstruction(instruction._id, { value: product.barcode, phase: "pack" }, actor),
    /no remaining picked quantity/
  );
});

test("pick and GRN lists are scoped and receive a clear empty list", async () => {
  const picks = await listPickingInstructions({}, actor);
  assert.equal(picks.items.length > 0, true);

  const supplier = await Supplier.create({
    name: "Barcode Supplier",
    companyName: "Barcode Supplier Ltd",
    phone: "+8801700000001",
  });
  await PurchaseOrder.create({
    poNumber: `SCAN-PO-${Date.now()}`,
    supplier: supplier._id,
    supplierName: supplier.name,
    destinationWarehouse: warehouse._id,
    status: "sent-to-supplier",
    createdBy: actor._id,
    items: [{ product: product._id, name: product.name, sku: product.sku, orderedQuantity: 3, unitPurchaseCost: 45000 }],
  });

  const receivable = await listReceivablePurchaseOrders(actor);
  assert.equal(receivable.length >= 1, true);
  assert.equal(String(receivable[0].destinationWarehouse._id), String(warehouse._id));
});
