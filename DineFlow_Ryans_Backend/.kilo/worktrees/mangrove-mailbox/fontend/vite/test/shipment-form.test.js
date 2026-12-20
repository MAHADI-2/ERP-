import test from "node:test";
import assert from "node:assert/strict";
import { buildShipmentPayload, extractApiList } from "../src/page/admin/shipmentForm.js";

test("shipment list normalization returns safe arrays for null API collections", () => {
  assert.deepEqual(extractApiList(null), []);
  assert.deepEqual(extractApiList({ data: { status: "success", data: { items: null } } }), []);
  assert.deepEqual(
    extractApiList({ data: { status: "success", orders: [{ _id: "order-1" }] } }, ["orders"]),
    [{ _id: "order-1" }]
  );
});

test("shipment payload supports manual courier and preserves an explicit zero COD amount", () => {
  const payload = buildShipmentPayload({
    orderId: "order-1",
    courierProviderId: "",
    trackingNumber: " TRACK-1 ",
    codAmountExpected: "0",
  }, [{
    _id: "order-1",
    orderStatus: "packed",
    warehouse: { _id: "warehouse-1" },
  }]);

  assert.deepEqual(payload, {
    orderId: "order-1",
    warehouseId: "warehouse-1",
    trackingNumber: "TRACK-1",
    codAmountExpected: 0,
  });
});

test("shipment payload rejects unavailable orders and missing warehouses", () => {
  assert.throws(() => buildShipmentPayload({
    orderId: "order-1",
    codAmountExpected: "10",
  }, []), /packed order/);

  assert.throws(() => buildShipmentPayload({
    orderId: "order-1",
    codAmountExpected: "10",
  }, [{ _id: "order-1", orderStatus: "packed", warehouse: null }]), /no warehouse/);
});
