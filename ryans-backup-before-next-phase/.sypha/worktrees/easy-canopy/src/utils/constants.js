export const constants = {
  SHIPPING: { insideDhaka: 60, outsideDhaka: 120, freeAbove: 50000 },
  LOW_STOCK_LIMIT: 5,
  COMPARE_MAX: 4,
  OTP_EXPIRES_MIN: 10,
  ORDER_FLOW: ["pending", "confirmed", "processing", "packed", "ready-for-dispatch", "shipped", "out-for-delivery", "delivered"],
  COMPANY: {
    name: "Ryans Clone",
    address: "Dhaka, Bangladesh",
    phone: "+8801XXXXXXXXX",
    email: "support@example.com",
  },
};


export const { SHIPPING, LOW_STOCK_LIMIT, COMPARE_MAX, OTP_EXPIRES_MIN, ORDER_FLOW, COMPANY } = constants;
