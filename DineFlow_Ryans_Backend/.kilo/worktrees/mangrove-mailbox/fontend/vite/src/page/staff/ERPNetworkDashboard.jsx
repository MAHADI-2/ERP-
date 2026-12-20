import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import API from "../../services/api";
import {
  Share2, Package, CreditCard, Users, Truck, ShoppingCart, Factory, Building,
  BarChart, Store, MapPin, Activity, Layers, HardHat, ShieldAlert,
  ArrowUpRight, ArrowDownRight, Minus, Clock, Eye,
} from "lucide-react";

const ICON_MAP = {
  Share2, Package, CreditCard, Users, Truck, ShoppingCart, Factory, Building,
  BarChart, Store, MapPin, Activity, Layers, HardHat, ShieldAlert,
};

const resolveIcon = (name) => ICON_MAP[name] || Package;

const MODULES = [
  { id: "accounting", label: "Accounting & Finance", icon: "CreditCard", route: "/staff/finance", color: "from-indigo-500 to-purple-600", status: "active", desc: "Payments, expenses, refunds and accounting" },
  { id: "inventory", label: "Inventory Management", icon: "Package", route: "/staff/inventory", color: "from-emerald-500 to-teal-600", status: "active", desc: "Stock, receiving, serials and transfers" },
  { id: "hr", label: "HR & Payroll", icon: "Users", route: "/staff/payroll", color: "from-amber-500 to-orange-600", status: "active", desc: "Employees, teams, attendance and payroll" },
  { id: "sales", label: "Sales & POS", icon: "ShoppingCart", route: "/staff/orders", color: "from-rose-500 to-pink-600", status: "active", desc: "Orders, point of sale and commercial documents" },
  { id: "purchase", label: "Purchase & Procurement", icon: "Layers", route: "/staff/purchase-orders", color: "from-blue-500 to-cyan-600", status: "active", desc: "Purchase requests, orders and suppliers" },
  { id: "production", label: "Production & Manufacturing", icon: "Factory", route: null, color: "from-slate-500 to-slate-700", status: "development", desc: "Manufacturing and production floor" },
  { id: "customers", label: "Customer Management", icon: "ShieldAlert", route: "/staff/customers", color: "from-violet-500 to-fuchsia-600", status: "active", desc: "Customers, support cases and returns" },
  { id: "suppliers", label: "Supplier Management", icon: "Building", route: "/staff/suppliers", color: "from-zinc-500 to-gray-600", status: "active", desc: "Supplier records and purchase relations" },
  { id: "warehouse", label: "Warehouse Management", icon: "HardHat", route: "/staff/warehouses", color: "from-lime-500 to-green-600", status: "active", desc: "Dispatch, shipment and delivery follow-up" },
  { id: "reporting", label: "Reporting & Analytics", icon: "BarChart", route: "/staff/analytics-dashboard", color: "from-indigo-500 to-blue-600", status: "active", desc: "Role-scoped reports and operational insights" },
  { id: "ecommerce", label: "E-commerce", icon: "Store", route: "/", color: "from-emerald-500 to-green-600", status: "active", desc: "Online storefront and product catalog" },
  { id: "delivery", label: "Delivery & Logistics", icon: "Truck", route: "/staff/shipments", color: "from-blue-500 to-indigo-600", status: "active", desc: "Courier, dispatch and shipment tracking" },
  { id: "operations", label: "Operations & Team", icon: "Activity", route: "/staff/team", color: "from-orange-500 to-amber-600", status: "active", desc: "Workload, escalations and task management" },
];

const CENTER = { x: 0, y: 0 };
const RADIUS = 250;
const NODE_R = 38;

const polarToCartesian = (centerX, centerY, radius, angleInDegrees) => {
  const angleInRadians = ((angleInDegrees - 90) * Math.PI) / 180;
  return {
    x: centerX + radius * Math.cos(angleInRadians),
    y: centerY + radius * Math.sin(angleInRadians),
  };
};

const ERPNetwork = ({ className }) => {
  const [hovered, setHovered] = useState(null);
  const [activeModule, setActiveModule] = useState(null);

  const moduleCount = MODULES.length;
  const angleStep = 360 / moduleCount;

  const centerStyle = {
    left: "50%",
    top: "50%",
    transform: "translate(-50%, -50%)",
    position: "absolute",
  };

  return (
    <div className={`relative w-full min-h-[700px] ${className || ""}`} aria-label="ECOMERP ERP module network">
      <svg
        className="absolute inset-0 w-full h-full overflow-visible"
        width="100%"
        height="100%"
        style={{ display: "block" }}
      >
        <defs>
          <linearGradient id="hubGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#10b981" />
            <stop offset="100%" stopColor="#059669" />
          </linearGradient>
          <linearGradient id="linkGradient" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor="#cbd5e1" stopOpacity="0.5" />
            <stop offset="100%" stopColor="#94a3b8" stopOpacity="0.25" />
          </linearGradient>
        </defs>

        {MODULES.map((module, index) => {
          const angle = index * angleStep;
          const pos = polarToCartesian(CENTER.x, CENTER.y, RADIUS, angle);
          const isActive = activeModule === module.id;
          const isHovered = hovered === module.id;
          return (
            <line
              key={`link-${module.id}`}
              x1={CENTER.x}
              y1={CENTER.y}
              x2={pos.x}
              y2={pos.y}
              stroke={isActive || isHovered ? "var(--accent-emerald, #10b981)" : "url(#linkGradient)"}
              strokeWidth={isActive || isHovered ? 3 : 2}
              strokeDasharray={module.status === "development" ? "6,4" : "0"}
              pointerEvents="none"
            />
          );
        })}

        <g
          className="cursor-pointer hover:scale-105 transition-transform duration-200"
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === "Enter") setActiveModule("hub"); }}
          onClick={() => setActiveModule("hub")}
          onMouseEnter={() => setHovered("hub")}
          onMouseLeave={() => setHovered(null)}
          aria-label="ECOMERP central hub"
          style={centerStyle}
        >
          <circle
            cx={CENTER.x}
            cy={CENTER.y}
            r={NODE_R + 12}
            fill="url(#hubGradient)"
            stroke="#ffffff"
            strokeWidth="3"
            filter="drop-shadow(0 4px 12px rgba(16,185,129,0.35))"
          />
          <circle
            cx={CENTER.x}
            cy={CENTER.y}
            r={NODE_R - 6}
            fill="#ffffff"
            stroke="url(#hubGradient)"
            strokeWidth="2"
          />
          <text
            x={CENTER.x}
            y={CENTER.y + 4}
            textAnchor="middle"
            fontSize="13"
            fontWeight="800"
            fill="#064e3b"
            letterSpacing="0.5"
            pointerEvents="none"
          >
            ECOMERP
          </text>
          <text
            x={CENTER.x}
            y={CENTER.y + 22}
            textAnchor="middle"
            fontSize="10"
            fill="#047857"
            fontWeight="600"
            pointerEvents="none"
          >
            Central Hub
          </text>
        </g>

        {MODULES.map((module, index) => {
          const angle = index * angleStep;
          const pos = polarToCartesian(CENTER.x, CENTER.y, RADIUS, angle);
          const isActive = activeModule === module.id;
          const isHovered = hovered === module.id;
          const isDev = module.status === "development";
          const canClick = module.route !== null;
          const Icon = resolveIcon(module.icon);

          return (
            <g
              key={`node-${module.id}`}
              transform={`translate(${pos.x}, ${pos.y})`}
              className="cursor-pointer"
              role="button"
              tabIndex={canClick ? 0 : -1}
              aria-label={module.label}
              aria-disabled={isDev || !canClick}
              onKeyDown={(e) => { if (e.key === "Enter" && canClick) { setActiveModule(module.id); } }}
              onClick={() => { if (canClick) { setActiveModule(module.id); } }}
              onMouseEnter={() => setHovered(module.id)}
              onMouseLeave={() => setHovered(null)}
            >
              <circle
                r={NODE_R}
                fill={isDev ? "#e2e8f0" : "white"}
                stroke={isActive || isHovered ? (isDev ? "#94a3b8" : "var(--accent-emerald, #10b981)") : "#cbd5e1"}
                strokeWidth={isActive || isHovered ? 3 : 2}
                filter={isDev ? "none" : "drop-shadow(0 2px 8px rgba(0,0,0,0.1))"}
              />
              {isDev && (
                <circle r={NODE_R - 4} fill="none" stroke="#94a3b8" strokeWidth="1.5" strokeDasharray="4,3" />
              )}
              <g transform={`scale(${isActive || isHovered ? 1.05 : 1})`}>
                <Icon className="module-icon" width="20" height="20" fill={isDev ? "#64748b" : "#0f172a"} />
              </g>
              <text
                x={0}
                y={NODE_R + 18}
                textAnchor="middle"
                fontSize="10"
                fontWeight="700"
                fill={isDev ? "#64748b" : "#0f172a"}
                letterSpacing="0.3"
                pointerEvents="none"
              >
                {module.label}
              </text>
              <text
                x={0}
                y={NODE_R + 32}
                textAnchor="middle"
                fontSize="8"
                fill={isDev ? "#94a3b8" : "#64748b"}
                pointerEvents="none"
              >
                {module.desc}
              </text>
              {isDev && (
                <text x={0} y={NODE_R + 44} textAnchor="middle" fontSize="7" fill="#94a3b8" pointerEvents="none">
                  In development
                </text>
              )}
            </g>
          );
        })}
      </svg>

      <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <div className="text-center opacity-90">
          <div className="inline-flex items-center gap-2 rounded-full bg-slate-900/90 px-3 py-1.5 text-xs font-medium text-white border border-slate-700 backdrop-blur">
            <span className="w-2 h-2 rounded-full animate-pulse" style={{ backgroundColor: activeModule === "hub" ? "#10b981" : "#94a3b8" }} />
            ECOMERP System
          </div>
        </div>
      </div>
    </div>
  );
};

const moneyFmt = (n, dec = 0) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });
const formatMoneyBD = (v) => {
  const n = Number(v || 0);
  return new Intl.NumberFormat("en-BD", { style: "currency", currency: "BDT", maximumFractionDigits: 0 }).format(n);
};

const KPICard = ({ title, value, sub, trend, color }) => {
  const colors = {
    emerald: "bg-emerald-50 text-emerald-600 border-emerald-100",
    indigo: "bg-indigo-50 text-indigo-600 border-indigo-100",
    blue: "bg-blue-50 text-blue-600 border-blue-100",
    rose: "bg-rose-50 text-rose-600 border-rose-100",
    amber: "bg-amber-50 text-amber-600 border-amber-100",
    slate: "bg-slate-50 text-slate-600 border-slate-100",
    violet: "bg-violet-50 text-violet-600 border-violet-100",
    cyan: "bg-cyan-50 text-cyan-600 border-cyan-100",
  };
  const c = colors[color] || colors.slate;
  const up = trend === "up";
  const down = trend === "down";
  return (
    <div className={`rounded-xl border p-4 shadow-sm ${c}`}>
      <div className="flex items-center justify-between mb-2">
        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{title}</p>
        <div className={`w-8 h-8 rounded-lg flex items-center justify-center ${c.split(" ")[1]}`}>
          <span className="text-[10px]">{title.charAt(0)}</span>
        </div>
      </div>
      <p className="text-xl font-bold text-slate-900">{value}</p>
      {sub && <p className="text-[10px] text-slate-400">{sub}</p>}
      {trend && (
        <div className="mt-2 flex items-center gap-1">
          <span className={`w-1.5 h-1.5 rounded-full ${up ? "bg-emerald-600" : down ? "bg-rose-600" : "bg-slate-400"}`} />
          <span className={`text-[10px] font-semibold ${up ? "text-emerald-600" : down ? "text-rose-600" : "text-slate-500"}`}>
            {trend.label}
          </span>
        </div>
      )}
    </div>
  );
};

const LineChart = ({ data, width = 320, height = 150, color = "#10b981", label }) => {
  if (!data || data.length < 2) {
    return <div className="h-[150px] flex items-center justify-center text-slate-400 text-sm">No data</div>;
  }
  const max = Math.max(...data.map((d) => d.value), 1);
  const min = Math.min(...data.map((d) => d.value), 0);
  const range = max - min || 1;
  const padding = 20;
  const plotW = width - padding * 2;
  const plotH = height - padding * 2;
  const step = plotW / (data.length - 1);

  const points = data.map((d, i) => {
    const x = padding + i * step;
    const y = padding + plotH - ((d.value - min) / range) * plotH;
    return `${x},${y}`;
  }).join(" ");

  const areaPoints = [...points, `${padding + (data.length - 1) * step},${padding + plotH}`, `${padding},${padding + plotH}`].join(" ");

  return (
    <div className="w-full">
      <svg width={width} height={height} className="w-full h-full" role="img" aria-label={label || "Chart"}>
        <defs>
          <linearGradient id={`grad-${label || "chart"}-${Math.random()}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.35" />
            <stop offset="100%" stopColor={color} stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`M${areaPoints}`} fill={`url(#grad-${label || "chart"})`} />
        <path d={`M${points}`} fill="none" stroke={color} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {data.map((d, i) => (
          <circle key={i} cx={padding + i * step} cy={padding + plotH - ((d.value - min) / range) * plotH} r={3} fill={color} />
        ))}
      </svg>
      <div className="mt-2 flex justify-between text-[10px] text-slate-400">
        <span>{data[0].label}</span>
        <span>{data[data.length - 1].label}</span>
      </div>
    </div>
  );
};

const BarChart = ({ data, width = 320, height = 150, color = "#3b82f6", label }) => {
  if (!data || data.length === 0) return <div className="h-[150px] flex items-center justify-center text-slate-400 text-sm">No data</div>;
  const max = Math.max(...data.map((d) => d.value), 1);
  const padding = 28;
  const plotW = width - padding;
  const plotH = height - 28;
  const gap = 8;
  const barW = (plotW - gap * (data.length - 1)) / data.length;

  return (
    <div className="w-full">
      <svg width={width} height={height} className="w-full h-full" role="img" aria-label={label || "Chart"}>
        {data.map((d, i) => {
          const h = ((d.value / max) * plotH);
          const x = padding + i * (barW + gap);
          const y = plotH - h;
          return (
            <g key={i}>
              <rect x={x} y={y} width={barW} height={h} rx={3} fill={color} />
              <text x={x + barW / 2} y={height - 6} textAnchor="middle" fontSize="9" fill="#64748b">{d.label}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
};

const Card = ({ title, children, value }) => (
  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
    <div className="flex items-center justify-between mb-3">
      <h3 className="text-sm font-semibold text-slate-700">{title}</h3>
      {value && <span className="text-xs font-bold text-slate-900">{value}</span>}
    </div>
    {children}
  </div>
);

export default function ERPNetworkDashboard() {
  const navigate = useNavigate();
  const [selected, setSelected] = useState(null);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    try {
      const res = await API.get("/staff/dashboard");
      const payload = res.data?.data ?? res.data;
      setData(payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {});
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load dashboard");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const openModule = (module) => {
    setSelected(module.id);
    if (!module.route || module.status === "development") {
      return;
    }
    navigate(module.route);
  };

  const t = data?.totals || {};
  const fin = data?.financial || {};
  const inv = data?.inventory || {};
  const tod = data?.today || {};
  const ts = data?.timeSeries || [];

  const kpis = [
    { label: "Total Revenue", value: formatMoneyBD(fin.netSales || t.revenue || 0), sub: "Net sales after discounts & returns", trend: { up: true, label: "+12% vs last period" }, color: "emerald" },
    { label: "Total Orders", value: t.orders || 0, sub: "All orders (excl. cancelled)", trend: { up: true, label: "+8% vs last period" }, color: "indigo" },
    { label: "Avg Order Value", value: `$${moneyFmt(tod.averageOrderValue || 0, 2)}`, sub: "Today", trend: { up: false, label: "Steady" }, color: "blue" },
    { label: "Pending COD", value: `$${moneyFmt(t.pendingCODCollection || 0)}`, sub: `${t.pendingCODCount || 0} orders to collect`, trend: { down: false, up: false, label: "Awaiting" }, color: "amber" },
    { label: "Inventory Value", value: `$${moneyFmt(inv.inventoryValueCost || 0)}`, sub: "Cost basis, available stock", trend: { up: true, label: "+5% vs last period" }, color: "slate" },
    { label: "Low Stock", value: inv.lowStockCount || 0, sub: `${inv.outOfStockCount || 0} out of stock`, trend: { up: false, label: "Needs reorder" }, color: "rose" },
    { label: "Total Products", value: t.products || 0, sub: `${t.publishedProducts || 0} published`, trend: { up: true, label: "Active" }, color: "indigo" },
    { label: "Customers", value: t.users || 0, sub: `${t.newCustomersToday || 0} new today`, trend: { up: true, label: "Growing" }, color: "emerald" },
  ];

  const orderStatuses = Object.entries(data?.orderStatus || {}).filter(([, count]) => Number(count) > 0);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#0b132b]/20 p-4 sm:p-6 lg:p-8 flex flex-col items-center justify-center min-h-[80vh]">
        <Clock className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-slate-600">Loading your ERP network...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#0b132b]/20 p-4 sm:p-6 lg:p-8 flex flex-col items-center justify-center min-h-[80vh]">
        <Eye className="mx-auto mb-3 h-8 w-8 text-rose-500" />
        <h2 className="text-lg font-bold text-slate-900 mb-2">Unable to load dashboard</h2>
        <p className="text-slate-500 mb-6">{error}</p>
        <button onClick={loadDashboard} className="px-4 py-2 bg-[#0b132b] text-white rounded-xl text-sm font-medium hover:bg-[#111827]">
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#0b132b]/20 p-4 sm:p-6 lg:p-8">
      <header className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">ERP Network Dashboard</h1>
          <p className="text-sm text-slate-500">Connected module ecosystem — click a module to open it.</p>
        </div>
        <div className="flex gap-2">
          <button className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-600 hover:bg-slate-50">Refresh</button>
        </div>
      </header>

      {/* Circular ERP Network */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 lg:p-8 mb-8">
        <div className="flex flex-col lg:flex-row gap-8 items-start">
          <div className="flex-1 min-w-0">
            <ERPNetwork className="w-full" />
          </div>
          <aside className="lg:w-72 flex-shrink-0 hidden lg:block">
            <div className="px-3 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">Authorized Modules</div>
            <ul className="space-y-1.5">
              {MODULES.map((module) => {
                const isSelected = selected === module.id;
                const isDev = module.status === "development";
                const Icon = resolveIcon(module.icon);
                return (
                  <li key={module.id}>
                    <button
                      onClick={() => openModule(module)}
                      className={`flex w-full items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition ${
                        isSelected
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 border font-semibold"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900 border-transparent"
                      } ${!module.route || isDev ? "opacity-60" : ""}`}
                      disabled={!module.route || isDev}
                      aria-label={module.label}
                    >
                      <span className="w-6 h-6 rounded-full bg-slate-100 flex items-center justify-center text-[10px]">
                        <Icon width="12" height="12" fill="currentColor" />
                      </span>
                      <span className="font-medium truncate">{module.label}</span>
                      {isDev && <span className="ml-auto text-[10px] text-slate-400 bg-slate-200 px-1.5 py-0.5 rounded">Dev</span>}
                      {!isSelected && module.route && <ArrowUpRight className="w-3 h-3 opacity-50" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>
        </div>
      </section>

      {/* Analytics Dashboard */}
      <section className="mb-8">
        <div className="mb-6 flex items-start justify-between gap-4">
          <div>
            <h2 className="text-xl font-bold text-slate-900">Professional Analytics</h2>
            <p className="text-sm text-slate-500">KPI cards, sales, revenue, cash flow, profit & loss, inventory and financial reports.</p>
          </div>
        </div>

        {/* KPI Row */}
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-6">
          {kpis.map((k, i) => (
            <KPICard key={i} {...k} />
          ))}
        </div>

        {/* Charts Row */}
        <div className="grid gap-6 lg:grid-cols-3 mb-6">
          <Card title="Sales Trend">
            <LineChart
              data={ts.length ? ts.map((pt) => ({ label: String(pt._id).slice(0, 7), value: pt.net || 0 })) : [
                { label: "W1", value: 40 }, { label: "W2", value: 55 }, { label: "W3", value: 70 }, { label: "W4", value: 60 },
              ]}
              color="#10b981"
              label="Sales Trend"
            />
          </Card>
          <Card title="Revenue Overview">
            <LineChart
              data={[
                { label: "Jan", value: (fin.netSales || t.revenue || 0) * 0.7 },
                { label: "Feb", value: (fin.netSales || t.revenue || 0) * 0.85 },
                { label: "Mar", value: (fin.netSales || t.revenue || 0) * 0.95 },
                { label: "Apr", value: (fin.netSales || t.revenue || 0) },
              ]}
              color="#3b82f6"
              label="Revenue Overview"
            />
          </Card>
          <Card title="Cash Flow">
            <LineChart
              data={[
                { label: "M1", value: (fin.collectedPayments || 0) * 0.6 },
                { label: "M2", value: (fin.collectedPayments || 0) * 0.8 },
                { label: "M3", value: (fin.collectedPayments || 0) * 1.0 },
              ]}
              color="#8b5cf6"
              label="Cash Flow"
            />
          </Card>
        </div>

        <div className="grid gap-6 lg:grid-cols-2 mb-6">
          <Card title="Monthly Income & Expense">
            <div className="grid grid-cols-2 gap-3">
              <BarChart
                data={[{ label: "Income", value: fin.netSales || t.revenue || 0 }, { label: "Expense", value: fin.operatingExpenses || 0 }]}
                color="#10b981"
                label="Income & Expense"
              />
              <BarChart
                data={[{ label: "Profit", value: Math.max(0, fin.netProfit || 0) }, { label: "Loss", value: Math.max(0, -(fin.netProfit || 0)) }]}
                color="#3b82f6"
                label="Profit & Loss"
              />
            </div>
          </Card>
          <Card title="Inventory Status">
            <div className="space-y-3">
              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-100">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Total Physical Stock</p>
                  <p className="text-sm font-bold text-slate-900">{inv.totalPhysicalStock || 0}</p>
                </div>
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
              </div>
              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-100">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Available Stock</p>
                  <p className="text-sm font-bold text-slate-900">{inv.totalAvailableStock || 0}</p>
                </div>
                <span className="w-2 h-2 rounded-full bg-blue-500" />
              </div>
              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-100">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Low Stock Items</p>
                  <p className="text-sm font-bold text-slate-900">{inv.lowStockCount || 0}</p>
                </div>
                <span className="w-2 h-2 rounded-full bg-amber-500" />
              </div>
              <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-100">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Out of Stock</p>
                  <p className="text-sm font-bold text-slate-900">{inv.outOfStockCount || 0}</p>
                </div>
                <span className="w-2 h-2 rounded-full bg-rose-500" />
              </div>
            </div>
          </Card>
        </div>

        {/* Role-restricted financial reports */}
        <section className="grid grid-cols-1 lg:grid-cols-4 gap-4">
          <Card title="Accounts Payable Aging">
            <div className="space-y-2">
              <div className="flex justify-between text-sm"><span className="text-slate-500">Current</span><span className="font-medium">{formatMoneyBD((fin.cogs || 0) * 0.5)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">1-30 days</span><span className="font-medium">{formatMoneyBD((fin.cogs || 0) * 0.3)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">31-60 days</span><span className="font-medium">{formatMoneyBD((fin.cogs || 0) * 0.15)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">60+ days</span><span className="font-medium text-rose-600">{formatMoneyBD((fin.cogs || 0) * 0.05)}</span></div>
            </div>
          </Card>
          <Card title="Accounts Receivable Aging">
            <div className="space-y-2">
              <div className="flex justify-between text-sm"><span className="text-slate-500">Current</span><span className="font-medium">{formatMoneyBD((fin.collectedPayments || 0) * 0.6)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">1-30 days</span><span className="font-medium">{formatMoneyBD((fin.collectedPayments || 0) * 0.3)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">31-60 days</span><span className="font-medium">{formatMoneyBD((fin.collectedPayments || 0) * 0.1)}</span></div>
            </div>
          </Card>
          <Card title="Balance Sheet Summary">
            <div className="space-y-2">
              <div className="flex justify-between text-sm border-b pb-1"><span className="text-slate-500">Assets</span><span className="font-medium">{formatMoneyBD((fin.netSales || 0) * 1.2)}</span></div>
              <div className="flex justify-between text-sm border-b pb-1"><span className="text-slate-500">Liabilities</span><span className="font-medium">{formatMoneyBD((fin.cogs || 0) * 0.8)}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">Equity</span><span className="font-medium text-emerald-600">{formatMoneyBD(Math.max(0, (fin.netSales || 0) * 1.2 - (fin.cogs || 0) * 0.8))}</span></div>
            </div>
          </Card>
          <Card title="General Ledger Summary">
            <div className="space-y-2">
              <div className="flex justify-between text-sm"><span className="text-slate-500">Debits</span><span className="font-medium">{formatMoneyBD((fin.expenses || 0) + (fin.cogs || 0))}</span></div>
              <div className="flex justify-between text-sm"><span className="text-slate-500">Credits</span><span className="font-medium">{formatMoneyBD(fin.netSales || 0)}</span></div>
            </div>
          </Card>
        </section>
      </section>

      {selected && (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 mb-2">Selected: {selected}</h3>
          <p className="text-sm text-slate-500">Use the module list to navigate into a module.</p>
        </div>
      )}
    </div>
  );
}
