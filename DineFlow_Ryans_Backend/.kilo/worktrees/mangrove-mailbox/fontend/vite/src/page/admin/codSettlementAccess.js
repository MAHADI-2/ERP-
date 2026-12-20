export const canManageCodSettlements = (permissions) =>
  Array.isArray(permissions) && permissions.includes("cod.settle");
