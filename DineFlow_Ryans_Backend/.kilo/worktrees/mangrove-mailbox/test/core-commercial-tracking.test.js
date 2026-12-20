import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import CommercialDocument from "../src/model/CommercialDocument.js";
import SerializedItem from "../src/model/SerializedItem.js";

test("commercial document validates core quotation fields", () => {
  const document = new CommercialDocument({
    documentType: "quotation",
    documentNumber: "QT-TEST-1",
    company: new mongoose.Types.ObjectId(),
    customerSnapshot: { name: "Walk-in" },
    items: [{
      product: new mongoose.Types.ObjectId(),
      name: "Test product",
      quantity: 2,
      unitPrice: 100,
      lineTotal: 200,
    }],
    subtotal: 200,
    total: 200,
    createdBy: new mongoose.Types.ObjectId(),
  });
  const error = document.validateSync();
  assert.equal(error, undefined);
  assert.equal(document.status, "draft");
});

test("serialized item validates serial and warehouse lifecycle fields", () => {
  const item = new SerializedItem({
    company: new mongoose.Types.ObjectId(),
    product: new mongoose.Types.ObjectId(),
    warehouse: new mongoose.Types.ObjectId(),
    serialNumber: "SERIAL-001",
  });
  assert.equal(item.validateSync(), undefined);
  assert.equal(item.status, "received");
});

test("commercial document rejects an empty item list", () => {
  const document = new CommercialDocument({
    documentType: "direct-invoice",
    documentNumber: "INV-TEST-1",
    company: new mongoose.Types.ObjectId(),
    customerSnapshot: { name: "Walk-in" },
    items: [],
    subtotal: 0,
    total: 0,
    createdBy: new mongoose.Types.ObjectId(),
  });
  const error = document.validateSync();
  assert.ok(error);
});
