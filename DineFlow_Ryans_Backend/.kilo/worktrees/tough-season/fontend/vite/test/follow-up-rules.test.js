import test from "node:test";
import assert from "node:assert/strict";
import {
  isFollowUpRole,
  isDeliveryAddressLocked,
  pickDeliveryAddress,
  DELIVERY_ADDRESS_EDITABLE_STATUSES,
  VEHICLE_LOCK_MESSAGE,
  statusColor,
} from "../src/utils/followUpRules.js";

test("follow-up roles are exactly admin, sales rep, branch manager and operations manager", () => {
  for (const role of ["sales-representative", "branch-manager", "operations-manager", "admin", "SALES_REPRESENTATIVE", " Branch Manager "]) {
    assert.ok(isFollowUpRole(role), `expected ${role} to be a follow-up role`);
  }
  for (const role of ["user", "customer", "warehouse-operator", "delivery-coordinator", "accountant", ""]) {
    assert.ok(!isFollowUpRole(role), `expected ${role} NOT to be a follow-up role`);
  }
});

test("delivery address is editable before vehicle loading and locked from shipped onward", () => {
  for (const status of DELIVERY_ADDRESS_EDITABLE_STATUSES) {
    assert.ok(!isDeliveryAddressLocked(status), `${status} should be editable`);
  }
  for (const status of ["shipped", "out-for-delivery", "delivered", "failed-delivery", "cancelled", "returned", "refunded"]) {
    assert.ok(isDeliveryAddressLocked(status), `${status} should be locked`);
  }
  assert.ok(isDeliveryAddressLocked(undefined));
  assert.ok(isDeliveryAddressLocked(""));
});

test("pickDeliveryAddress keeps only delivery fields and never touches profile fields", () => {
  const input = {
    name: "Receiver",
    phone: "+8801700000000",
    address: "House 1",
    city: "Dhaka",
    district: "Dhaka",
    division: "Dhaka",
    profileName: "Customer Name",
    profileAddress: "Permanent address",
    internalNote: "secret",
  };
  const patch = pickDeliveryAddress(input);
  assert.deepEqual(Object.keys(patch).sort(), ["address", "city", "district", "division", "name", "phone"]);
  assert.ok(!("profileName" in patch));
  assert.ok(!("profileAddress" in patch));
  assert.ok(!("internalNote" in patch));
  assert.deepEqual(pickDeliveryAddress(null), {});
  assert.deepEqual(pickDeliveryAddress(undefined), {});
});

test("vehicle lock message is the required user-facing text", () => {
  assert.equal(VEHICLE_LOCK_MESSAGE, "Delivery address cannot be changed because the product has already been loaded into the delivery vehicle.");
});

test("statusColor returns a color derived only from the saved status", () => {
  const pending = statusColor("pending");
  const delivered = statusColor("delivered");
  const unknown = statusColor("weird-status");
  assert.ok(pending.bg && pending.text);
  assert.notEqual(delivered.bg, pending.bg);
  assert.ok(unknown.bg);
});
