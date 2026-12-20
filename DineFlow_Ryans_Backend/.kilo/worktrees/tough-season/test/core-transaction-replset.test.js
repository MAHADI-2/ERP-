import test from "node:test";
import assert from "node:assert/strict";
import mongoose from "mongoose";
import { createTestMongoReplicaSet } from "./helpers/memoryMongo.js";
import CommercialDocument from "../src/model/CommercialDocument.js";
import Order from "../src/model/Order.js";
import { resetTransactionSupportForTests, withRequiredTransaction } from "../src/utils/transaction.js";

let replSet;

test.before(async () => {
  replSet = await createTestMongoReplicaSet();
  await mongoose.connect(replSet.getUri());
  resetTransactionSupportForTests();
});

test.after(async () => {
  await mongoose.disconnect();
  await replSet?.stop();
});

const makeData = (suffix) => {
  const company = new mongoose.Types.ObjectId();
  const actor = new mongoose.Types.ObjectId();
  const product = new mongoose.Types.ObjectId();
  const warehouse = new mongoose.Types.ObjectId();
  const shippingAddress = {
    name: `Customer ${suffix}`,
    phone: "123456",
    address: "Test address",
    city: "Dhaka",
  };
  return { company, actor, product, warehouse, shippingAddress };
};

test("commercial document and order commit atomically in a replica set", async () => {
  const data = makeData("commit");
  await withRequiredTransaction(async (session) => {
    await CommercialDocument.create([{
      documentType: "quotation",
      documentNumber: "QT-TX-COMMIT",
      company: data.company,
      customerSnapshot: { name: "Customer commit" },
      items: [{ product: data.product, name: "Test", quantity: 1, unitPrice: 100, lineTotal: 100 }],
      subtotal: 100,
      total: 100,
      createdBy: data.actor,
    }], { session });
    await Order.create([{
      orderNumber: "TX-COMMIT",
      company: data.company,
      items: [{ product: data.product, name: "Test", price: 100, qty: 1 }],
      shippingAddress: data.shippingAddress,
      warehouse: data.warehouse,
      total: 100,
    }], { session });
  });
  assert.equal(await CommercialDocument.countDocuments({ documentNumber: "QT-TX-COMMIT" }), 1);
  assert.equal(await Order.countDocuments({ orderNumber: "TX-COMMIT" }), 1);
});

test("commercial document and order rollback together on failure", async () => {
  const data = makeData("rollback");
  await assert.rejects(
    withRequiredTransaction(async (session) => {
      await CommercialDocument.create([{
        documentType: "direct-invoice",
        documentNumber: "INV-TX-ROLLBACK",
        company: data.company,
        customerSnapshot: { name: "Customer rollback" },
        items: [{ product: data.product, name: "Test", quantity: 1, unitPrice: 100, lineTotal: 100 }],
        subtotal: 100,
        total: 100,
        createdBy: data.actor,
      }], { session });
      await Order.create([{
        orderNumber: "TX-ROLLBACK",
        company: data.company,
        items: [{ product: data.product, name: "Test", price: 100, qty: 1 }],
        shippingAddress: data.shippingAddress,
        warehouse: data.warehouse,
        total: 100,
      }], { session });
      throw new Error("forced transaction failure");
    }),
    /forced transaction failure/,
  );
  assert.equal(await CommercialDocument.countDocuments({ documentNumber: "INV-TX-ROLLBACK" }), 0);
  assert.equal(await Order.countDocuments({ orderNumber: "TX-ROLLBACK" }), 0);
});
