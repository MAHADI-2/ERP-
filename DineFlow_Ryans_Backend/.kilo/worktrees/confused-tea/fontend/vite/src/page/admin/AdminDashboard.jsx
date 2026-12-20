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
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4 mb-8">
        <StatCard title="Total Revenue" value={`$${moneyFmt(fin.netSales || t.revenue || 0)}`} sub="Net sales after discounts &amp; returns" trend={{ up: true, label: "+12% vs last period" }} icon={TrendingUp} color="emerald" to="/admin/finance" />
        <StatCard title="Total Orders" value={t.orders || 0} sub="All orders (excl. cancelled)" icon={ShoppingBag} color="indigo" to="/admin/orders" />
        <StatCard title="Avg Order Value" value={`$${moneyFmt(tod.averageOrderValue || 0, 2)}`} sub="Today" icon={CreditCard} color="blue" to="/admin/dashboard/orders/delivered" />
        <StatCard title="Pending COD" value={`$${moneyFmt(t.pendingCODCollection || 0)}`} sub={`${t.pendingCODCount || 0} orders to collect`} trend={{ up: false, label: "Awaiting collection" }} icon={Truck} color="amber" to="/admin/dashboard/orders/cod-pending" />
      </div>

      {isOwnerDashboard && ownerSummary?.kpis && (
        <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4 mb-8">
          <StatCard title="Total Revenue" value={`৳ ${moneyFmt(ownerSummary.kpis.totalRevenue?.value || 0)}`} sub="Paid orders, entire company" icon={TrendingUp} color="emerald" to="/admin/finance" />
          <StatCard title="Total Expenses" value={`৳ ${moneyFmt(ownerSummary.kpis.totalExpenses?.value || 0)}`} sub="Entire company" icon={CreditCard} color="rose" to="/admin/finance" />
          <StatCard title="Pending Approvals" value={ownerSummary.kpis.pendingApprovals?.value || 0} sub="Expense, purchase, and refund" icon={AlertTriangle} color="amber" to="/admin/finance" />
          <StatCard title="Employees" value={ownerSummary.kpis.employees?.value || 0} sub="Active company employees" icon={Users} color="slate" to="/admin/employees" />
        </div>
      )}

      {/* Second KPI row */}
      <div className="grid gap-5 sm:grid-cols-2 lg:grid-cols-4 mb-8">
        <StatCard title="Inventory Value" value={`$${moneyFmt(inv.inventoryValueCost || 0)}`} sub="Cost basis, available stock" icon={Package} color="slate" to="/admin/inventory" />
        <StatCard title="Low Stock" value={inv.lowStockCount || 0} sub={`${inv.outOfStockCount || 0} out of stock`} trend={{ up: false, label: "Needs reorder" }} icon={AlertTriangle} color="rose" to="/admin/dashboard/inventory/low-stock" />
        <StatCard title="Total Products" value={t.products || 0} sub={`${t.publishedProducts || 0} published`} icon={Package} color="indigo" to="/admin/products" />
        <StatCard title="Customers" value={t.users || 0} sub={`${t.newCustomersToday || 0} new today`} icon={Users} color="emerald" to="/admin/customers" />
      </div>

      <div className="grid gap-5 lg:grid-cols-3 mb-8">
        {/* Sales chart */}
        <div className="chart-container">
          <span className="chart-title">Sales Trend</span>
          <div className="h-56 flex items-end gap-2 px-2 py-4 overflow-x-auto scrollbar-hide">
            {ts.length ? ts.map((pt) => {
              const max = Math.max(...ts.map((x) => x.net || 0));
              const h = max ? Math.max(20, ((pt.net || 0) / max) * 180) : 30;
              return (
                <div key={pt._id} className="flex flex-col items-center gap-1">
                  <div className="w-6 bg-emerald-500 rounded-t-sm" style={{ height: `${h}px` }} />
                  <span className="text-[10px] text-slate-500">{String(pt._id).slice(0, 7)}</span>
                </div>
              );
            }) : (
              <div className="flex h-full items-center justify-center text-slate-400 text-xs">No sales data yet</div>
            )}
          </div>
          <p className="text-xs text-slate-400 mt-2 text-center">Daily net sales (last period)</p>
        </div>

        {/* Orders by status */}
        <div className="chart-container">
          <span className="chart-title">Orders by Status</span>
          <div className="space-y-3">
            {orderStatuses.length ? orderStatuses.slice(0, 6).map(([status, count]) => (
              <div key={status} className="flex items-center gap-3">
                <div className="w-24 bg-slate-100 rounded-full h-2.5 overflow-hidden">
                  <div className="bg-indigo-600 h-full" style={{ width: `${Math.min(100, (count / Math.max(1, t.orders || 1)) * 100)}%` }} />
                </div>
                <span className="text-sm text-slate-600 capitalize">{status.replace(/-/g, " ")}</span>
                <span className="ml-auto text-sm font-semibold text-slate-900">{count}</span>
              </div>
            )) : <p className="py-8 text-center text-sm text-slate-400">No order data yet</p>}
          </div>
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
        <div className="chart-container">
          <div className="flex items-center justify-between mb-4">
            <span className="chart-title">Low Stock Alerts</span>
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

        <div className="chart-container">
          <div className="flex items-center justify-between mb-4">
            <span className="chart-title">Today's Performance</span>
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
