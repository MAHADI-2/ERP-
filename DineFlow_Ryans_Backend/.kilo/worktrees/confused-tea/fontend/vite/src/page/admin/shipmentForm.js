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
