import test from "node:test";
import assert from "node:assert/strict";
import { buildBulkShipmentPayload } from "./shipmentForm.js";

const readyOrders = [
  { _id: "order-1", orderNumber: "ORD-1", orderStatus: "packed", warehouse: "warehouse-1" },
  { _id: "order-2", orderNumber: "ORD-2", orderStatus: "packed", warehouse: { _id: "warehouse-1" } },
];

test("builds a bulk shipment request for multiple ready orders", () => {
  assert.deepEqual(
    buildBulkShipmentPayload(["order-1", "order-2"], readyOrders, "courier-1"),
    { orderIds: ["order-1", "order-2"], courierProviderId: "courier-1" },
  );
});

test("rejects an empty selection and selections over the bulk limit", () => {
  assert.throws(() => buildBulkShipmentPayload([], readyOrders), /Select at least one/);
  assert.throws(
    () => buildBulkShipmentPayload(Array.from({ length: 201 }, (_, index) => `order-${index}`), readyOrders),
    /no more than 200/,
  );
});

test("rejects duplicate or no-longer-ready orders", () => {
  assert.throws(() => buildBulkShipmentPayload(["order-1", "order-1"], readyOrders), /more than once/);
  assert.throws(
    () => buildBulkShipmentPayload(["order-3"], readyOrders),
    /no longer ready/,
  );
});
