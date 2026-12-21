import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  TrendingUp,
  ShoppingBag,
  Package,
  CreditCard,
  AlertTriangle,
  Truck,
  Users,
  RefreshCw,
  ArrowRight,
  } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useWorkspace } from "../../context/WorkspaceContext";
import {
  Button,
  Badge,
  StatCard,
  PageHeader,
  EmptyState,
  } from "../../componant/ui";
import { AreaTrend, Donut, EmptyChart } from "../../components/dashboard/Charts";

const moneyFmt = (n, dec = 0) => Number(n || 0).toLocaleString("en-US", { minimumFractionDigits: dec, maximumFractionDigits: dec });

const SkeletonStat = () => (
  <div className="stat-card">
    <div className="flex items-center justify-between">
      <div>
        <div className="skeleton-text" style={{ width: "40%" }} />
        <div className="skeleton-text mt-2" style={{ width: "60%" }} />
      </div>
      <div className="skeleton-circle"></div>
    </div>
  </div>
);

const SkeletonChart = () => (
  <div className="chart-container h-64">
    {[1, 2, 3, 4].map((i) => (
      <div key={i} className="skeleton-text mb-2" style={{ width: i % 2 === 0 ? "55%" : "80%" }} />
    ))}
  </div>
);

const TrendBadge = ({ up, label }) => (
  <Badge variant={up ? "success" : "soft"} className="flex items-center gap-1">
    <span className={`w-1.5 h-1.5 rounded-full ${up ? "bg-emerald-600" : "bg-slate-400"}`} />
    {label}
  </Badge>
);

const ChartTile = ({ title, value, sub, trend, Icon, color }) => (
  <div className="stat-card flex flex-col">
    <div className="flex items-center justify-between mb-3">
      <p className="stat-label">{title}</p>
      <div className="w-10 h-10 rounded-xl flex items-center justify-center" style={{ backgroundColor: color.bg || "#e2e8f0" }}>
        <Icon className="h-5 w-5" style={{ color: color.icon || "#64748b" }} />
      </div>
    </div>
    <p className="stat-value">{value}</p>
    {sub && <p className="stat-sub text-slate-500">{sub}</p>}
    {trend && <TrendBadge {...trend} />}
  </div>
);

const SalesMountainChart = ({ points = [] }) => {
  const values = points.map((p) => Math.max(0, Number(p.net || 0)));
  const labels = points.map((p) => String(p._id || "").slice(5) || "—");
  const hasData = values.some((v) => v > 0);
  if (!points.length || !hasData) {
    return <div className="flex h-56 items-center justify-center text-slate-400 text-xs">No sales data yet</div>;
  }

  const w = 640;
  const h = 220;
  const pad = { top: 18, right: 18, bottom: 28, left: 42 };
  const iw = w - pad.left - pad.right;
  const ih = h - pad.top - pad.bottom;
  const max = Math.max(...values, 1);
  const step = values.length > 1 ? iw / (values.length - 1) : iw;
  const coords = values.map((v, i) => {
    const x = pad.left + (values.length > 1 ? i * step : iw / 2);
    const y = pad.top + ih - (v / max) * ih;
    return { x, y, v, label: labels[i] };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
  const areaPath = `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(pad.top + ih).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(pad.top + ih).toFixed(1)} Z`;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((t) => ({ t, value: max * t, y: pad.top + ih - t * ih }));
  const labelEvery = Math.max(1, Math.ceil(coords.length / 8));

  return (
    <div className="h-56 w-full">
      <svg viewBox={`0 0 ${w} ${h}`} className="h-full w-full" role="img" aria-label="Sales trend chart">
        <defs>
          <linearGradient id="salesMountainFill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#10b981" stopOpacity="0.35" />
            <stop offset="100%" stopColor="#10b981" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        {ticks.map((tick) => (
          <g key={tick.t}>
            <line x1={pad.left} x2={w - pad.right} y1={tick.y} y2={tick.y} stroke="#e2e8f0" strokeDasharray="4 4" />
            <text x={pad.left - 6} y={tick.y + 3} textAnchor="end" fontSize="9" fill="#94a3b8">
              {tick.value >= 1000 ? `${(tick.value / 1000).toFixed(1)}k` : Math.round(tick.value)}
            </text>
          </g>
        ))}
        <path d={areaPath} fill="url(#salesMountainFill)" />
        <path d={linePath} fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
        {coords.map((c, i) => (
          <g key={`${c.label}-${i}`}>
            <circle cx={c.x} cy={c.y} r="3" fill="#10b981" stroke="#ffffff" strokeWidth="1.5" />
            {(i % labelEvery === 0 || i === coords.length - 1) && (
              <text x={c.x} y={h - 6} textAnchor="middle" fontSize="9" fill="#64748b">{c.label}</text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
};

export default function AdminDashboard() {
  const { userInfo } = useAuth();
  const { workspace, permissions, loading: wsLoading, error: workspaceError } = useWorkspace();
  const navigate = useNavigate();
  const [data, setData] = useState(null);
  const [ownerSummary, setOwnerSummary] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadData = useCallback(async () => {
    if (wsLoading) return;
    if (!workspace) {
      setError(workspaceError || "Unable to load your workspace.");
      setLoading(false);
      return;
    }
    if (!permissions.includes("reports.view")) {
      const staffRoute = workspace.menu?.find((item) => item.route)?.route || "/staff/403";
      navigate(staffRoute, { replace: true });
      return;
    }
    setLoading(true);
    try {
      const role = String(userInfo?.role || "").toLowerCase().replace(/_/g, "-");
      const [res, staffRes] = await Promise.all([
        API.get("/admin/dashboard/comprehensive"),
        ["admin", "super-admin", "business-owner"].includes(role)
          ? API.get("/staff/dashboard").catch(() => null)
          : Promise.resolve(null),
      ]);
      setData(res.data.data || res.data);
      const staffPayload = staffRes?.data?.data || staffRes?.data;
      setOwnerSummary(staffPayload?.kpis ? staffPayload : null);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load dashboard");
    } finally {
      setLoading(false);
    }
  }, [workspace, permissions, workspaceError, wsLoading, navigate, userInfo]);

  useEffect(() => {
    if (!userInfo) {
      navigate("/login");
      return;
    }
    const role = String(userInfo.role || "").toLowerCase();
    if (role === "user" || role === "customer") {
      navigate("/");
      return;
    }
    if (!wsLoading) loadData();
  }, [userInfo, navigate, loadData, wsLoading]);

  const colors = {
    emerald: { bg: "bg-emerald-50", icon: "text-emerald-600" },
    indigo: { bg: "bg-indigo-50", icon: "text-indigo-600" },
    blue: { bg: "bg-blue-50", icon: "text-blue-600" },
    rose: { bg: "bg-rose-50", icon: "text-rose-600" },
    amber: { bg: "bg-amber-50", icon: "text-amber-600" },
    slate: { bg: "bg-slate-50", icon: "text-slate-600" },
  };

  const iconColors = {
    TrendingUp: colors.emerald,
    ShoppingBag: colors.indigo,
    Package: colors.blue,
    CreditCard: colors.rose,
    Truck: colors.amber,
    Users: colors.slate,
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#f8fafc] px-4 py-6 sm:px-6 lg:px-8">
        <PageHeader title="Executive Dashboard" subtitle="Real-time business performance" />
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4 mb-8">
          {[1, 2, 3, 4].map((i) => <SkeletonStat key={i} />)}
        </div>
        <div className="grid gap-5 lg:grid-cols-3">
          <SkeletonChart />
          <SkeletonChart />
          <SkeletonChart />
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-[#f8fafc] px-4 py-6 sm:px-6 lg:px-8">
        <PageHeader title="Executive Dashboard" subtitle="Real-time business performance" />
        <EmptyState
          title="Unable to load dashboard"
          description={error}
          action={
            <Button variant="emerald" onClick={loadData}>
              <RefreshCw className="w-4 h-4 mr-2" /> Refresh
            </Button>
          }
        />
      </div>
    );
  }

  const d = data || {};
  const t = d.totals || {};
  const fin = d.financial || {};
  const inv = d.inventory || {};
  const tod = d.today || {};
  const ts = d.timeSeries || [];
  const orderStatuses = Object.entries(d.orderStatus || {}).filter(([, count]) => Number(count) > 0);
  const dashboardRole = String(workspace?.employee?.role || userInfo?.role || "").toLowerCase().replace(/_/g, "-");
  const isOwnerDashboard = ["admin", "super-admin", "business-owner"].includes(dashboardRole);

  if (d.restricted) {
    return (
      <div className="min-h-screen bg-[#f8fafc] px-4 py-6 sm:px-6 lg:px-8">
        <PageHeader title="Executive Dashboard" subtitle="Real-time business performance" />
        <EmptyState
          title="No branch or warehouse assigned"
          description="Your dashboard is limited to your assigned region. Ask an administrator to assign your account to the correct branch or warehouse; no company-wide data is shown here."
        />
      </div>
    );
  }

  const name = workspace?.employee?.name || userInfo?.name || "Administrator";
  const role = (workspace?.employee?.role || userInfo?.role || "admin").replace(/-/g, " ");

  return (
    <div className="min-h-screen bg-[#f8fafc] px-4 py-6 sm:px-6 lg:px-8">
      <PageHeader
        title="Executive Dashboard"
        subtitle={`Welcome back, ${name}. Here is how your business performed today.`}
        breadcrumbs={
          <div className="breadcrumb">
            <span>Home</span>
            <span className="text-slate-400">/</span>
            <span className="text-slate-600 font-medium">Dashboard</span>
          </div>
        }
        actions={
          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={loadData}>
              <RefreshCw className="w-3.5 h-3.5 mr-1.5" /> Refresh
            </Button>
            <Button variant="emerald" size="sm" onClick={() => navigate("/")}>
              New Order <ArrowRight className="w-3.5 h-3.5 ml-1" />
            </Button>
          </div>
        }
      />

      {/* KPI Row */}
      <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Net sales" value={`৳ ${moneyFmt(fin.netSales || t.revenue || 0)}`} sub="After discounts and returns" icon={TrendingUp} color="emerald" to="/admin/finance" />
        <StatCard title="Total orders" value={moneyFmt(t.orders || 0)} sub="All recorded orders" icon={ShoppingBag} color="indigo" to="/admin/orders" />
        <StatCard title="Average order value" value={`৳ ${moneyFmt(tod.averageOrderValue || 0, 2)}`} sub="Today" icon={CreditCard} color="blue" to="/admin/dashboard/orders/delivered" />
        <StatCard title="Pending COD" value={`৳ ${moneyFmt(t.pendingCODCollection || 0)}`} sub={`${moneyFmt(t.pendingCODCount || 0)} orders awaiting collection`} icon={Truck} color="amber" to="/admin/dashboard/orders/cod-pending" />
      </div>

      {isOwnerDashboard && ownerSummary?.kpis && (
        <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard title="Company revenue" value={`৳ ${moneyFmt(ownerSummary.kpis.totalRevenue?.value || 0)}`} sub="Paid orders, company-wide" icon={TrendingUp} color="emerald" to="/admin/finance" />
          <StatCard title="Company expenses" value={`৳ ${moneyFmt(ownerSummary.kpis.totalExpenses?.value || 0)}`} sub="Recorded expenses" icon={CreditCard} color="rose" to="/admin/finance" />
          <StatCard title="Pending approvals" value={moneyFmt(ownerSummary.kpis.pendingApprovals?.value || 0)} sub="Expense, purchase, and refund" icon={AlertTriangle} color="amber" to="/admin/finance" />
          <StatCard title="Employees" value={moneyFmt(ownerSummary.kpis.employees?.value || 0)} sub="Active company employees" icon={Users} color="slate" to="/admin/employees" />
        </div>
      )}

      {/* Second KPI row */}
      <div className="mb-7 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard title="Inventory valuation" value={`৳ ${moneyFmt(inv.inventoryValueCost || 0)}`} sub="Available stock at cost" icon={Package} color="slate" to="/admin/inventory" />
        <StatCard title="Stock exceptions" value={moneyFmt(inv.lowStockCount || 0)} sub={`${moneyFmt(inv.outOfStockCount || 0)} out of stock`} icon={AlertTriangle} color="rose" to="/admin/dashboard/inventory/low-stock" />
        <StatCard title="Products" value={moneyFmt(t.products || 0)} sub={`${moneyFmt(t.publishedProducts || 0)} published`} icon={Package} color="indigo" to="/admin/products" />
        <StatCard title="Customers" value={moneyFmt(t.users || 0)} sub={`${moneyFmt(t.newCustomersToday || 0)} new today`} icon={Users} color="emerald" to="/admin/customers" />
      </div>

      <div className="mb-7 grid gap-5 lg:grid-cols-[1.6fr_1fr]">
        <div className="chart-container rounded-2xl border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-2 flex items-start justify-between gap-3"><div><span className="chart-title">Sales trend</span><p className="mt-1 text-xs text-slate-500">Real net sales recorded by the selected reporting period</p></div><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700">{ts.length} periods</span></div>
          {ts.length > 1
            ? <AreaTrend data={ts.map((point) => ({ label: String(point._id || "").slice(5) || "—", value: Number(point.net || 0) }))} color="emerald" labels={ts.map((point) => String(point._id || "").slice(5) || "—")} height={260} unit="৳ " />
            : <EmptyChart label="No sales data in this reporting period" height={260} />}
        </div>

        <div className="chart-container rounded-2xl border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-3"><span className="chart-title">Order status mix</span><p className="mt-1 text-xs text-slate-500">Live counts across order statuses</p></div>
          {orderStatuses.length
            ? <Donut data={orderStatuses.slice(0, 6).map(([status, count]) => ({ label: status.replace(/-/g, " "), value: Number(count) || 0 }))} centerLabel="Orders" centerValue={moneyFmt(t.orders || 0)} size={220} />
            : <EmptyChart label="No order status data yet" height={220} />}
        </div>

        {/* Quick actions */}
        <div className="chart-container bg-white">
          <span className="chart-title">Quick Actions</span>
          <div className="grid gap-2">
            <Button variant="outline" className="w-full justify-start text-left text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 border-transparent" onClick={() => navigate("/admin/orders")}>
              <ShoppingBag className="w-4 h-4 mr-2" /> Manage Orders
            </Button>
            <Button variant="outline" className="w-full justify-start text-left text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 border-transparent" onClick={() => navigate("/admin/products")}>
              <Package className="w-4 h-4 mr-2" /> Update Products
            </Button>
            <Button variant="outline" className="w-full justify-start text-left text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 border-transparent" onClick={() => navigate("/admin/inventory")}>
              <Truck className="w-4 h-4 mr-2" /> Check Inventory
            </Button>
            <Button variant="outline" className="w-full justify-start text-left text-slate-700 hover:bg-emerald-50 hover:text-emerald-700 border-transparent" onClick={() => navigate("/admin/finance")}>
              <CreditCard className="w-4 h-4 mr-2" /> Review Finance
            </Button>
          </div>
        </div>
      </div>

      {/* Recent activity / low stock */}
      <div className="grid gap-5 lg:grid-cols-2">
        <div className="chart-container rounded-2xl border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <span className="chart-title">Low stock alerts</span>
            <Button variant="outline" size="sm" onClick={() => navigate("/admin/inventory")}>View all <ArrowRight className="w-3 h-3 ml-1" /></Button>
          </div>
          {(inv.lowStockProducts || []).length ? (
            <div className="space-y-3">
              {(inv.lowStockProducts || []).map((p) => (
                <div key={p.productId} className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-100">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{p.name}</p>
                    <p className="text-xs text-slate-500">{p.sku || ""} {p.warehouse?.name ? `· ${p.warehouse.name}` : ""}</p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-rose-600">{p.available || 0} left</p>
                    <span className="text-[10px] text-rose-500 font-bold">Below threshold</span>
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <EmptyState title="Stock levels look good" description="No products below their reorder threshold." />
          )}
        </div>

        <div className="chart-container rounded-2xl border-slate-200 bg-white p-5 shadow-sm">
          <div className="flex items-center justify-between mb-4">
            <span className="chart-title">Today's performance</span>
          </div>
          <div className="space-y-4">
            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-100">
              <div>
                <p className="text-sm font-semibold text-slate-900">Orders today</p>
                <p className="text-xs text-slate-500">Delivered &amp; paid</p>
              </div>
              <p className="text-sm font-bold text-slate-900">{tod.orders || 0}</p>
            </div>
            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-100">
              <div>
                <p className="text-sm font-semibold text-slate-900">Revenue today</p>
                <p className="text-xs text-slate-500">Net sales</p>
              </div>
              <p className="text-sm font-bold text-slate-900">$${moneyFmt(tod.revenue || 0)}</p>
            </div>
            <div className="flex items-center justify-between p-3 bg-slate-50 rounded-lg border border-slate-100">
              <div>
                <p className="text-sm font-semibold text-slate-900">New customers</p>
                <p className="text-xs text-slate-500">Registered today</p>
              </div>
              <p className="text-sm font-bold text-slate-900">{tod.newCustomers || 0}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
