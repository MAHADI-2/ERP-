export const formatObjectLabel = (value) => {
  if (Array.isArray(value)) {
    return value.map(formatObjectLabel).filter(Boolean).join(", ");
  }
  if (!value || typeof value !== "object") return String(value ?? "");

  const label = value.name || value.code || value.title || value.label || value.email || value._id || value.id;
  return label ? String(label) : JSON.stringify(value);
};
