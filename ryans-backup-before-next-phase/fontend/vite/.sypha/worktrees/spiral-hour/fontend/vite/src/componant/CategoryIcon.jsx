import { getCategoryIcon, getCategoryIconName, shouldSkipFill } from "../utils/categoryIcon";

export default function CategoryIcon({ category, size = 40, className = "" }) {
  const Icon = getCategoryIcon(category);
  const iconName = getCategoryIconName(category);

  return (
    <Icon
      size={size}
      strokeWidth={1.5}
      color="#15803d"
      fill={shouldSkipFill(iconName) ? "none" : "#dcfce7"}
      className={className}
    />
  );
}
