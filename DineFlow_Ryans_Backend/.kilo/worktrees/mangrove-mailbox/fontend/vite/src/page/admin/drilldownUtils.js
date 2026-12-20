export const normalizeDrilldownResponse = (responseData) => {
  const payload = responseData?.data ?? responseData;
  if (!payload || typeof payload !== "object" || Array.isArray(payload)) return null;
  return {
    ...payload,
    items: Array.isArray(payload.items) ? payload.items : [],
  };
};
