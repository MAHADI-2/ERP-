import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import {
  LayoutDashboard, ShoppingBag, Package, Truck, CreditCard, RotateCcw, Scan,
  Banknote, Mail, Users, Shield, Users as UsersIcon, BarChart3, TrendingUp,
  AlertTriangle, RefreshCw, Clock, List, CheckCircle, LogOut,
} from "lucide-react";
import API from "../../services/api";
import { useWorkspace } from "../../context/WorkspaceContext";

const fmtInt = (n) => Number(n || 0).toLocaleString();

const ICONS = {
  LayoutDashboard, ShoppingBag, Package, Truck, CreditCard, RotateCcw, Scan,
  Banknote, Mail, Users, Shield, UsersIcon, BarChart3, TrendingUp,
  AlertTriangle, RefreshCw, Clock, List, CheckCircle, LogOut,
};
const resolveIcon = (name) => ICONS[name] || Package;

const colorByKey = (key) => {
  const map = {
    orders: { bg: "bg-blue-50", text: "text-blue-600" },
    pendingOrders: { bg: "bg-blue-50", text: "text-blue-600" },
    revenue: { bg: "bg-emerald-50", text: "text-emerald-600" },
    netSales: { bg: "bg-emerald-50", text: "text-emerald-600" },
    grossProfit: { bg: "bg-indigo-50", text: "text-indigo-600" },
    collectedPayments: { bg: "bg-blue-50", text: "text-blue-600" },
    pendingCOD: { bg: "bg-orange-50", text: "text-orange-600" },
    pendingRefunds: { bg: "bg-rose-50", text: "text-rose-600" },
    pendingPOs: { bg: "bg-amber-50", text: "text-amber-600" },
    lowStock: { bg: "bg-amber-50", text: "text-amber-600" },
    outOfStock: { bg: "bg-rose-50", text: "text-rose-600" },
    stockValue: { bg: "bg-indigo-50", text: "text-indigo-600" },
    openTickets: { bg: "bg-blue-50", text: "text-blue-600" },
    openReturns: { bg: "bg-rose-50", text: "text-rose-600" },
    todayOrders: { bg: "bg-blue-50", text: "text-blue-600" },
    todayRevenue: { bg: "bg-emerald-50", text: "text-emerald-600" },
    todaySales: { bg: "bg-emerald-50", text: "text-emerald-600" },
    pendingGRNs: { bg: "bg-amber-50", text: "text-amber-600" },
    branches: { bg: "bg-slate-50", text: "text-slate-600" },
    warehouses: { bg: "bg-slate-50", text: "text-slate-600" },
    suspended: { bg: "bg-rose-50", text: "text-rose-600" },
    employees: { bg: "bg-slate-50", text: "text-slate-600" },
    coupons: { bg: "bg-slate-50", text: "text-slate-600" },
    openExpenses: { bg: "bg-slate-50", text: "text-slate-600" },
  };
  return map[key] || { bg: "bg-slate-100", text: "text-slate-600" };
};

const StatCard = ({ label, value, to, statKey }) => {
  const color = colorByKey(statKey);
  const Icon = resolveIcon(statKey === "pendingCOD" || statKey === "pendingRefunds" ? (statKey === "pendingCOD" ? "Banknote" : "RotateCcw") : label.toLowerCase().includes("profit") ? "TrendingUp" : label.toLowerCase().includes("stock") ? "Package" : "ShoppingBag");
  return (
    <Link
      to={to || "#"}
      className="group block rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm hover:border-emerald-300 hover:shadow-md transition"
      onClick={(e) => { if (!to) e.preventDefault(); }}
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
        </div>
        <div className={`p-3 rounded-xl ${color.bg} ${color.text}`}>
          <Icon className="h-6 w-6" />
        </div>
      </div>
      {to && (
        <div className="mt-4 flex items-center justify-end text-xs font-semibold text-emerald-600 group-hover:opacity-90 transition">
          View details
        </div>
      )}
    </Link>
  );
};

const ActionItem = ({ label, to, icon: IconName }) => {
  const Icon = resolveIcon(IconName);
  return (
    <Link to={to || "#"} className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition border border-transparent hover:border-emerald-200" onClick={(e) => { if (!to) e.preventDefault(); }}>
      <Icon className="w-4 h-4" />
      {label}
    </Link>
  );
};

const sectionCard = (header, body) => (
  <div className="rounded-xl border border-slate-200 bg-white shadow-sm mb-6 overflow-hidden">
    <div className="border-b border-slate-100 px-4 py-3 bg-slate-50">{header}</div>
    <div className="p-4">{body}</div>
  </div>
);

export default function StaffDashboard() {
  const { employee, permissions } = useWorkspace();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await API.get("/staff/dashboard");
      setData(res.data.data || res.data);
    } catch (err) {
      const status = err.response?.status;
      if (status === 403) {
        setError("You do not have permission to view this dashboard.");
      } else if (status === 401) {
        setError("Session expired. Please log in again.");
      } else if (!err.response) {
        setError("Cannot reach the server. Check that the backend is running, then try again.");
      } else {
        setError(err.response?.data?.message || "Unable to load dashboard.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const role = employee?.role || "staff";
  const scope = data?.scope || {};

  const kpis = data?.kpis || {};
  const kpiEntries = Object.entries(kpis);

  const renderList = (items, emptyMessage) => {
    if (!items || items.length === 0) {
      return <p className="text-sm text-slate-500 text-center py-4">{emptyMessage}</p>;
    }
    return (
      <ul className="divide-y divide-slate-100">
        {items.map((item, i) => (
          <li key={i} className="px-4 py-3 text-sm">
            <div className="flex justify-between items-start">
              <div>
                <p className="text-slate-900 font-medium">{item.label}</p>
                {item.action && <p className="text-xs text-slate-500 mt-0.5">{item.action}</p>}
              </div>
              {item.to && <Link to={item.to} className="text-xs text-emerald-600 hover:underline">Go</Link>}
            </div>
          </li>
        ))}
      </ul>
    );
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-slate-600">Loading your {role} dashboard...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-rose-500" />
        <h2 className="text-lg font-bold text-slate-900 mb-2">Unable to load dashboard</h2>
        <p className="text-slate-500 mb-6">{error}</p>
        <button onClick={loadDashboard} className="px-4 py-2 bg-[#0b132b] text-white rounded-xl text-sm font-medium hover:bg-[#111827]">
          Try again
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <p className="text-slate-600">No dashboard data available.</p>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{role.replace(/\b\w/g, (c) => c.toUpperCase())} Dashboard</h1>
          <p className="text-sm text-slate-500">
            Welcome back, {employee?.name}. {employee?.branch ? `Branch scope: ` : ""}{scope.assignmentRequired ? "No active region/warehouse assignment" : scope.warehouse ? "Assigned warehouse scope" : "Company-wide scope"}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          {permissions.includes("reports.view") && (
            <Link to="/admin/dashboard" className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
              Admin Dashboard
            </Link>
          )}
          <button onClick={loadDashboard} className="flex items-center gap-2 px-3 py-2 border border-slate-300 rounded-lg text-sm text-slate-700 hover:bg-slate-50">
            <RefreshCw className="w-4 h-4" /> Refresh
          </button>
        </div>
      </div>

      {scope.assignmentRequired && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          No active region or warehouse assignment is configured for this account. Ask an administrator to assign a branch, region, or warehouse to see its orders and tasks.
        </div>
      )}

      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4 mb-8">
        {kpiEntries.length === 0 ? (
          <p className="col-span-full text-center py-8 text-slate-500">No key metrics available for your role.</p>
        ) : (
          kpiEntries.map(([key, item]) => (
            <StatCard key={key} statKey={key} label={item.label} value={fmtInt(item.value)} to={item.to} />
          ))
        )}
      </div>

      {/* Pending approvals */}
      {data.pendingApprovals && data.pendingApprovals.length > 0 && sectionCard(
        <span className="text-sm font-bold text-slate-900 uppercase tracking-wider">Pending Approvals</span>,
        renderList(data.pendingApprovals, "No pending approvals.")
      )}

      {/* Alerts */}
      {data.alerts && data.alerts.length > 0 && sectionCard(
        <span className="text-sm font-bold text-slate-900 uppercase tracking-wider">Alerts</span>,
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {data.alerts.map((a, i) => (
            <div key={i} className={`p-3 rounded-xl border ${a.severity === "high" ? "bg-rose-50 border-rose-100 text-rose-800" : "bg-slate-50 border-slate-100 text-slate-700"}`}>
              <p className="text-sm font-medium">{a.label}</p>
              <p className="text-xs mt-1">{fmtInt(a.value)}</p>
              {a.to && <Link to={a.to} className="mt-2 text-xs text-emerald-600 hover:underline block">View details</Link>}
            </div>
          ))}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Work queue */}
        {data.workQueue && data.workQueue.length > 0 && sectionCard(
          <span className="text-sm font-bold text-slate-900 uppercase tracking-wider">Work Queue</span>,
          renderList(data.workQueue, "No assigned work items.")
        )}
        {/* Quick actions */}
        {data.quickActions && data.quickActions.length > 0 && sectionCard(
          <span className="text-sm font-bold text-slate-900 uppercase tracking-wider">Quick Actions</span>,
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
            {data.quickActions.map((a, i) => (
              <ActionItem key={i} label={a.label} to={a.to} icon={a.icon || "LayoutDashboard"} />
            ))}
          </div>
        )}
      </div>

      {/* Reports */}
      {data.reports && data.reports.length > 0 && sectionCard(
        <span className="text-sm font-bold text-slate-900 uppercase tracking-wider">Reports</span>,
        renderList(data.reports, "No reports available.")
      )}

      <div className="mt-6 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-500">
        Role: <span className="font-medium text-slate-900">{role}</span>{" "}
        {employee?.branch ? `Branch: ${employee?.branch}` : ""}
        {employee?.department ? `· Department: ${employee?.department}` : ""}
      </div>
    </div>
  );
}
