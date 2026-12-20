export const extractApiList = (response, keys = ["items"]) => {
  const body = response?.data;
  const payload = body?.data ?? body ?? response;
  if (Array.isArray(payload)) return payload;

  for (const key of keys) {
    if (Array.isArray(payload?.[key])) return payload[key];
  }
  if (Array.isArray(payload?.items)) return payload.items;
  return [];
};

export const buildShipmentPayload = (form, packedOrders) => {
  const order = packedOrders.find((item) => String(item._id) === String(form.orderId));
  if (!order || order.orderStatus !== "packed") {
    throw new Error("Select an available packed order.");
  }

  const warehouseId = typeof order.warehouse === "object"
    ? order.warehouse?._id
    : order.warehouse;
  if (!warehouseId) throw new Error("The selected order has no warehouse assigned.");

  const codAmountExpected = Number(form.codAmountExpected);
  if (!Number.isFinite(codAmountExpected) || codAmountExpected < 0) {
    throw new Error("Enter a valid COD expected amount.");
  }

  return {
    orderId: order._id,
    warehouseId,
    ...(form.courierProviderId ? { courierProviderId: form.courierProviderId } : {}),
    trackingNumber: String(form.trackingNumber || "").trim(),
    codAmountExpected,
  };
};

export const buildBulkShipmentPayload = (orderIds, readyOrders, courierProviderId) => {
  if (!Array.isArray(orderIds) || orderIds.length === 0) {
    throw new Error("Select at least one packed order.");
  }
  if (orderIds.length > 200) {
    throw new Error("Select no more than 200 orders at a time.");
  }
  if (new Set(orderIds.map(String)).size !== orderIds.length) {
    throw new Error("The same order cannot be selected more than once.");
  }

  const orderById = new Map(readyOrders.map((order) => [String(order._id), order]));
  for (const id of orderIds) {
    const order = orderById.get(String(id));
    if (!order || order.orderStatus !== "packed") {
      throw new Error("One or more selected orders are no longer ready to ship. Refresh the list.");
    }
    if (!order.warehouse) {
      throw new Error(`${order.orderNumber || "An order"} has no warehouse assigned.`);
    }
  }

  return {
    orderIds: orderIds.map(String),
    ...(courierProviderId ? { courierProviderId } : {}),
  };
};
