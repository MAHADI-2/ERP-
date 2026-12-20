import { forwardRef } from "react";
import { Link } from "react-router-dom";

export const Button = forwardRef(({ className = "", children, disabled, type = "button", variant = "primary", size = "md", ...props }, ref) => {
  const base = "btn transition-colors";
  const variants = {
    primary: "btn-primary",
    emerald: "btn-emerald",
    outline: "btn-outline",
    ghost: "btn-ghost",
  };
  const sizes = { sm: "btn-sm", md: "", icon: "btn-icon" };
  return (
    <button ref={ref} type={type} disabled={disabled} className={`${base} ${variants[variant]} ${sizes[size]} ${className}`} {...props}>
      {children}
    </button>
  );
});

Button.displayName = "Button";

export const Badge = ({ className = "", children, variant = "soft" }) => {
  const variants = {
    soft: "badge-soft",
    success: "badge-success",
    warning: "badge-warning",
    danger: "badge-danger",
    info: "badge-info",
    outline: "badge-outline",
  };
  return <span className={`badge ${variants[variant]} ${className}`}>{children}</span>;
};

export const StatCard = ({ title, value, sub, trend, icon: Icon, color, to }) => {
  const colorMap = {
    emerald: { bg: "bg-emerald-50", ring: "text-emerald-600 border-emerald-100" },
    indigo: { bg: "bg-indigo-50", ring: "text-indigo-600 border-indigo-100" },
    blue: { bg: "bg-blue-50", ring: "text-blue-600 border-blue-100" },
    rose: { bg: "bg-rose-50", ring: "text-rose-600 border-rose-100" },
    amber: { bg: "bg-amber-50", ring: "text-amber-600 border-amber-100" },
    slate: { bg: "bg-slate-50", ring: "text-slate-600 border-slate-100" },
  };
  const c = colorMap[color || "emerald"];
  return (
    <div className="stat-card">
      <p className="stat-label">{title}</p>
      <p className="stat-value">{value}</p>
      {sub && <p className="stat-sub">{sub}</p>}
      {trend && (
        <p className={`stat-trend ${trend.up ? "text-emerald-600" : trend.down ? "text-rose-600" : "text-slate-500"}`}>
          {trend.icon} {trend.label}
        </p>
      )}
      {Icon && (
        <div className={`icon-wrap ${c.bg} ${c.ring}`}>
          <Icon className="h-5 w-5" />
        </div>
      )}
      {to && (
        <Link to={to} className="mt-4 flex items-center justify-end text-xs font-semibold text-slate-500 hover:text-emerald-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600">
          View details
        </Link>
      )}
    </div>
  );
};

export const PageHeader = ({ title, subtitle, actions, breadcrumbs }) => {
  return (
    <div className="page-header">
      <div>
        {breadcrumbs && <div className="breadcrumb">{breadcrumbs}</div>}
        <span className="kicker">{title}</span>
        <h1>{title}</h1>
        {subtitle && <span className="subtitle">{subtitle}</span>}
      </div>
      <div className="flex items-center gap-2">{actions}</div>
    </div>
  );
};

export const EmptyState = ({ icon: Icon, title, description, action }) => (
  <div className="empty-state">
    {Icon && <div className="icon"><Icon className="h-8 w-8" /></div>}
    <h3>{title}</h3>
    {description && <p>{description}</p>}
    {action}
  </div>
);

export const Skeleton = ({ className = "", circle = false, lines = 3 }) => (
  <div className={`skeleton ${circle ? "skeleton-circle" : ""} ${className}`}>
    {Array.from({ length: lines }).map((_, i) => (
      <div key={i} className="skeleton-text" style={{ width: i === lines - 1 ? "60%" : "100%" }} />
    ))}
  </div>
);

export const ChartContainer = ({ children, title, className = "" }) => (
  <div className={`chart-container ${className}`}>
    {title && <span className="chart-title">{title}</span>}
    {children}
  </div>
);
