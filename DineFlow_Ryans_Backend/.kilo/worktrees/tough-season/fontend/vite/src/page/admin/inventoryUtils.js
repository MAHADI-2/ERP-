export const getInventoryItemsFromResponse = (response) => {
  const payload = response?.data ?? response;
  return Array.isArray(payload?.items) ? payload.items : [];
};

export const getAvailableInventoryStock = (inventory = {}) => {
  const stock = inventory || {};
  return Math.max(
    0,
    Number(stock.physicalStock || 0)
      - Number(stock.reservedStock || 0)
      - Number(stock.inTransitStock || 0),
  );
};
