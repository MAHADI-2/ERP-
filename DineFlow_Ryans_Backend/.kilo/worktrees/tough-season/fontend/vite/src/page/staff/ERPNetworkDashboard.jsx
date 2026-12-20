import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import API from "../../services/api";
import {
  Share2, Package, CreditCard, Users, Truck, ShoppingCart, Factory, Building,
  BarChart, Store, MapPin, Activity, Layers, HardHat, ShieldAlert,
} from "lucide-react";

const ICON_MAP = {
  Share2, Package, CreditCard, Users, Truck, ShoppingCart, Factory, Building,
  BarChart, Store, MapPin, Activity, Layers, HardHat, ShieldAlert,
};

const resolveIcon = (name) => ICON_MAP[name] || Package;

const MODULES = [
  {
    id: "accounting",
    label: "Accounting & Finance",
    icon: "CreditCard",
    route: "/staff/finance",
    color: "from-indigo-500 to-purple-600",
    status: "active",
  },
  {
    id: "inventory",
    label: "Inventory Management",
    icon: "Package",
    route: "/staff/inventory",
    color: "from-emerald-500 to-teal-600",
    status: "active",
  },
  {
    id: "hr",
    label: "HR & Payroll",
    icon: "Users",
    route: "/staff/payroll",
    color: "from-amber-500 to-orange-600",
    status: "active",
  },
  {
    id: "sales",
    label: "Sales & POS",
    icon: "ShoppingCart",
    route: "/staff/orders",
    color: "from-rose-500 to-pink-600",
    status: "active",
  },
  {
    id: "purchase",
    label: "Purchase & Procurement",
    icon: "Layers",
    route: "/staff/purchase-orders",
    color: "from-blue-500 to-cyan-600",
    status: "active",
  },
  {
    id: "production",
    label: "Production & Manufacturing",
    icon: "Factory",
    route: null,
    color: "from-slate-500 to-slate-700",
    status: "development",
  },
  {
    id: "customers",
    label: "Customer Management",
    icon: "ShieldAlert",
    route: "/staff/customers",
    color: "from-violet-500 to-fuchsia-600",
    status: "active",
  },
  {
    id: "suppliers",
    label: "Supplier Management",
    icon: "Building",
    route: "/staff/suppliers",
    color: "from-zinc-500 to-gray-600",
    status: "active",
  },
  {
    id: "warehouse",
    label: "Warehouse Management",
    icon: "HardHat",
    route: "/staff/warehouses",
    color: "from-lime-500 to-green-600",
    status: "active",
  },
  {
    id: "reporting",
    label: "Reporting & Analytics",
    icon: "BarChart",
    route: "/staff/analytics-dashboard",
    color: "from-indigo-500 to-blue-600",
    status: "active",
  },
  {
    id: "ecommerce",
    label: "E-commerce",
    icon: "Store",
    route: "/",
    color: "from-emerald-500 to-green-600",
    status: "active",
  },
  {
    id: "delivery",
    label: "Delivery & Logistics",
    icon: "Truck",
    route: "/staff/shipments",
    color: "from-blue-500 to-indigo-600",
    status: "active",
  },
  {
    id: "operations",
    label: "Operations & Team",
    icon: "Activity",
    route: "/staff/team",
    color: "from-orange-500 to-amber-600",
    status: "active",
  },
];

const CENTER = { x: 0, y: 0 };
const RADIUS = 260;
const NODE_R = 42;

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
  const navigate = useNavigate();

  const moduleCount = MODULES.length;
  const angleStep = 360 / moduleCount;

  const centerStyle = {
    left: "50%",
    top: "50%",
    transform: "translate(-50%, -50%)",
    position: "absolute",
  };

  return (
    <div className={`relative w-full min-h-[600px] ${className || ""}`} aria-label="ECOMERP ERP module network">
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

        {/* Connecting lines between hub and each module, drawn first so they sit behind nodes */}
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

        {/* Hub */}
        <g
          className="cursor-pointer hover:scale-105 transition-transform duration-200"
          role="button"
          tabIndex={0}
          onKeyDown={(e) => { if (e.key === "Enter") setActiveModule("hub"); }}
          onClick={() => setActiveModule("hub")}
          onMouseEnter={() => setHovered("hub")}
          onMouseLeave={() => setHovered(null)}
          aria-label="ECOMERP central hub"
        >
          <circle
            cx={CENTER.x}
            cy={CENTER.y}
            r={NODE_R + 10}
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
            y={CENTER.y + 5}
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

        {/* Module nodes */}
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
              onKeyDown={(e) => { if (e.key === "Enter" && canClick) navigate(module.route); }}
              onClick={() => { if (canClick) { navigate(module.route); setActiveModule(module.id); } }}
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
                y={NODE_R + 16}
                textAnchor="middle"
                fontSize="10.5"
                fontWeight="700"
                fill={isDev ? "#64748b" : "#0f172a"}
                letterSpacing="0.3"
                pointerEvents="none"
                dy="0em"
              >
                {module.label}
              </text>
              {isDev && (
                <text x={0} y={NODE_R + 28} textAnchor="middle" fontSize="8" fill="#94a3b8" pointerEvents="none">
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

export default function ERPNetworkDashboard() {
  const navigate = useNavigate();
  const [selected, setSelected] = useState(null);

  const openModule = (module) => {
    setSelected(module.id);
    if (!module.route || module.status === "development") {
      return;
    }
    navigate(module.route);
  };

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

      <section className="rounded-2xl border border-slate-200 bg-white shadow-sm p-6 lg:p-8">
        <div className="flex flex-col lg:flex-row gap-6">
          <aside className="lg:w-80 flex-shrink-0">
            <div className="px-3 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">Modules</div>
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
                      <span className="font-medium">{module.label}</span>
                      {isDev && <span className="ml-auto text-[10px] text-slate-400 bg-slate-200 px-1.5 py-0.5 rounded">Dev</span>}
                      {!isSelected && module.route && <ChevronIcon />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </aside>

          <div className="flex-1 min-w-0">
            <ERPNetwork className="w-full" />
          </div>
        </div>
      </section>

      {selected && (
        <div className="mt-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
          <h3 className="text-sm font-bold text-slate-900 mb-2">Selected: {selected}</h3>
          <p className="text-sm text-slate-500">Use the sidebar to navigate into a module.</p>
        </div>
      )}
    </div>
  );
}

const ChevronIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="opacity-50">
    <polyline points="9 18 15 12 9 6" />
  </svg>
);
