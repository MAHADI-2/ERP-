export const unwrapAuthSession = (response) => (
  response?.data?.data || response?.data || response
);
