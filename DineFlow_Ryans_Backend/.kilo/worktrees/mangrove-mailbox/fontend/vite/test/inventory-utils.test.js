import test from "node:test";
import assert from "node:assert/strict";
import {
  getAvailableInventoryStock,
  getInventoryItemsFromResponse,
} from "../src/page/admin/inventoryUtils.js";

test("inventory available stock excludes reserved and in-transit units", () => {
  assert.equal(getAvailableInventoryStock({
    physicalStock: 30,
    reservedStock: 4,
    inTransitStock: 6,
  }), 20);
  assert.equal(getAvailableInventoryStock({ physicalStock: 5, reservedStock: 2, inTransitStock: 8 }), 0);
  assert.equal(getAvailableInventoryStock(null), 0);
});

test("inventory page reads items from the API response envelope", () => {
  const items = [{ _id: "inventory-1", physicalStock: 382 }];
  assert.deepEqual(getInventoryItemsFromResponse({ status: "success", data: { items } }), items);
  assert.deepEqual(getInventoryItemsFromResponse({ items }), items);
  assert.deepEqual(getInventoryItemsFromResponse({ status: "success", data: {} }), []);
});
