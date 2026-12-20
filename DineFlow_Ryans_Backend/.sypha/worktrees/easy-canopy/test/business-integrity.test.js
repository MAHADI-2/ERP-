import "./helpers/testDb.js";
import test from "node:test";
import assert from "node:assert/strict";
import Inventory from "../src/model/Inventory.js";
import Order from "../src/model/Order.js";
import Return from "../src/model/Return.js";
import StockMovement from "../src/model/StockMovement.js";
import { supportsTransactions, withTransaction } from "../src/utils/transaction.js";

const hasUniqueCompoundIndex = (schema, expectedKeys) =>
  schema.indexes().some(([keys, options]) =>
    options.unique &&
    Object.keys(expectedKeys).length === Object.keys(keys).length &&
    Object.entries(expectedKeys).every(([key, direction]) => keys[key] === direction)
  );

test("transaction support requires a replica set or sharded topology", () => {
  assert.equal(supportsTransactions({ setName: "rs0" }), true);
  assert.equal(supportsTransactions({ msg: "isdbgrid" }), true);
  assert.equal(supportsTransactions({ isWritablePrimary: true }), false);
  assert.equal(supportsTransactions({}), false);
});

test("transactional writes fail closed before invoking work when MongoDB is disconnected", async () => {
  let invoked = false;
  await assert.rejects(
    withTransaction(async () => { invoked = true; }),
    (error) => error.statusCode === 503 && /MongoDB is not connected/.test(error.message)
  );
  assert.equal(invoked, false);
});

test("inventory uniqueness and stock-operation idempotency are schema-enforced", () => {
  // Variant-aware inventory: unique on product+warehouse(+variant).
  const inventoryKeys = Inventory.schema.indexes().find(([keys, options]) => options.unique);
  assert.ok(inventoryKeys, "Inventory should have a unique compound index");
  assert.ok(Object.keys(inventoryKeys[0]).includes("product"), "unique index must include product");
  assert.ok(Object.keys(inventoryKeys[0]).includes("warehouse"), "unique index must include warehouse");
  const movementKeys = StockMovement.schema.indexes().find(([keys, options]) => keys.idempotencyKey === 1);
  assert.ok(movementKeys, "StockMovement.idempotencyKey should be indexed");
  assert.equal(movementKeys[1].unique, true);
  assert.equal(movementKeys[1].sparse, true);
});

test("orders preserve separate payment/order state and item price-cost snapshots", () => {
  assert.ok(Order.schema.path("paymentStatus"));
  assert.ok(Order.schema.path("orderStatus"));
  assert.ok(Order.schema.path("items").schema.path("price"));
  assert.ok(Order.schema.path("items").schema.path("purchaseCost"));
});

test("return request idempotency is scoped per customer", () => {
  assert.equal(
    hasUniqueCompoundIndex(Return.schema, { customer: 1, idempotencyKey: 1 }),
    true
  );
});
