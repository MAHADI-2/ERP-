export const staffLoginCredentials = (contact, password) => {
  const value = String(contact || "").trim();
  return value.includes("@")
    ? { email: value, password }
    : { phone: value, password };
};
