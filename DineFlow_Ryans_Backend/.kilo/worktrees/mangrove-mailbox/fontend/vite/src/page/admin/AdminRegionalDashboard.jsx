import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, RefreshCw } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "./utils.js";

const regionTitle = { division: "Division", district: "District", upazila: "Upazila", warehouse: "Warehouse" };

export default function AdminRegionalDashboard() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const { regionType, regionId } = useParams();
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [range, setRange] = useState("monthly");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ range });
      const { data } = await API.get(`/regions/${regionType}/${regionId}?${params}`);
      setDashboard(data?.data || data);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load regional dashboard");
    } finally {
      setLoading(false);
    }
  }, [regionType, regionId, range]);

  useEffect(() => {
    const role = String(userInfo?.role || "").toLowerCase();
    if (!userInfo || role === "user" || role === "customer") {
      navigate(role === "user" || role === "customer" ? "/" : "/login");
      return;
    }
    load();
  }, [userInfo, navigate, load]);

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading regional dashboard...</p></div>;
  }

  const a = dashboard?.analytics || {};
  const inv = dashboard?.inventory || {};
  const team = Array.isArray(dashboard?.team) ? dashboard.team : [];
  const lowStockProducts = Array.isArray(inv.lowStockProducts) ? inv.lowStockProducts : [];

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/staff/regions" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Regions
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">{regionTitle[regionType] || "Region"} Dashboard</h1>
            <p className="mt-1 text-sm text-slate-500">{dashboard?.regionId ? `Managing ${dashboard.regionId}` : ""}</p>
          </div>
          <div className="flex gap-2 w-full sm:w-auto">
            {["weekly", "monthly", "yearly"].map((r) => (
              <button
                key={r}
                onClick={() => setRange(r)}
                className={`rounded-xl px-3 py-1.5 text-sm font-medium transition ${range === r ? "bg-emerald-600 text-white" : "bg-white border border-slate-300 text-slate-600 hover:border-emerald-300"}`}
              >
                {r.charAt(0).toUpperCase() + r.slice(1)}
              </button>
            ))}
          </div>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="grid gap-5 sm:grid-cols-3 lg:grid-cols-4 mb-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Total Orders</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{a.totalOrders || 0}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Completed Orders</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">{a.completedOrders || 0}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Total Revenue</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">৳ {money(a.totalRevenue || 0)}</p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">Avg Order Value</p>
            <p className="mt-1 text-2xl font-bold text-slate-900">৳ {money(Math.round(a.averageOrderValue || 0))}</p>
          </div>
        </div>

        <div className="grid gap-6 lg:grid-cols-3">
          {/* Sales Analytics */}
          <div className="lg:col-span-2 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Regional Sales Analytics</h2>
              <div className="flex gap-2">
                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">COD: ৳ {money(a.codSales || 0)}</span>
                <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-semibold text-blue-700">Online: ৳ {money(a.onlineSales || 0)}</span>
              </div>
            </div>
            <div className="grid gap-3 text-sm">
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">Total Orders</span><span className="font-medium">{a.totalOrders || 0}</span>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">Completed Orders</span><span className="font-medium">{a.completedOrders || 0}</span>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">COD Sales</span><span className="font-medium text-slate-900">৳ {money(a.codSales || 0)}</span>
              </div>
              <div className="flex justify-between pb-2">
                <span className="text-slate-500">Online Sales</span><span className="font-medium text-slate-900">৳ {money(a.onlineSales || 0)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-2">
                <span className="text-slate-500">Returns</span><span className="font-medium text-rose-600">{a.returns || 0}</span>
              </div>
            </div>
          </div>

          {/* Regional Inventory */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900 mb-4">Regional Inventory</h2>
            <div className="grid gap-3 text-sm mb-4">
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">Total Products</span><span className="font-medium">{inv.totalProducts || 0}</span>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">Physical Stock</span><span className="font-medium">{inv.totalPhysicalStock || 0}</span>
              </div>
              <div className="flex justify-between border-b border-slate-100 pb-2">
                <span className="text-slate-500">Reserved Stock</span><span className="font-medium">{inv.totalReservedStock || 0}</span>
              </div>
              <div className="flex justify-between pb-2">
                <span className="text-slate-500">Available Stock</span><span className="font-medium text-emerald-700">{inv.totalAvailableStock || 0}</span>
              </div>
              <div className="flex justify-between border-t border-slate-100 pt-2">
                <span className="text-slate-500">Low Stock Products</span><span className="font-medium text-rose-600">{inv.lowStockCount || 0}</span>
              </div>
            </div>
            {lowStockProducts.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
                <p className="text-xs font-semibold text-amber-800 mb-1">Low Stock Alerts</p>
                <ul className="text-xs text-amber-700 space-y-1">
                  {lowStockProducts.slice(0, 5).map((p) => (
                    <li key={p.product?._id || p.inventoryId}>{p.product?.name || "Product"} — {p.availableStock || 0} left</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>

        {/* Regional Team */}
        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900 mb-4">Regional Team</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50">
                  <th className="px-5 py-3 text-slate-500 font-semibold">Name</th>
                  <th className="px-5 py-3 text-slate-500 font-semibold">Role</th>
                  <th className="px-5 py-3 text-slate-500 font-semibold">Employee ID</th>
                  <th className="px-5 py-3 text-slate-500 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {team.length === 0 ? (
                  <tr><td colSpan={4} className="px-5 py-8 text-center text-slate-500">No team members assigned.</td></tr>
                ) : (
                  team.map((m) => (
                    <tr key={m._id} className="group hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">{m.name || "—"}</td>
                      <td className="px-5 py-3 text-slate-600 capitalize">{m.role || "—"}</td>
                      <td className="px-5 py-3 text-slate-600">{m.employeeId || "—"}</td>
                      <td className="px-5 py-3">
                        <span className="inline-flex items-center gap-1">
                          <span className="h-2 w-2 rounded-full bg-emerald-500" />
                          <span className="text-xs text-emerald-700 font-medium">Active</span>
                        </span>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
