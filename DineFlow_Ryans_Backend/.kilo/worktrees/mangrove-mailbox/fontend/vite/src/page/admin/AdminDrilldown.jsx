import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, RefreshCw, AlertTriangle, Inbox } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "./utils.js";
import { normalizeDrilldownResponse } from "./drilldownUtils.js";

/**
 * Generic dashboard drill-down page.
 *
 * Every dashboard card links here with a real, server-side filtered list:
 *   /admin/dashboard/orders/:metric       (all, pending-fulfillment, today,
 *                                          delivered, cod-pending,
 *                                          failed-delivery, cancelled,
 *                                          refund-pending, online-paid)
 *   /admin/dashboard/inventory/:metric    (all, low-stock, out-of-stock)
 *   /admin/dashboard/customers/:metric    (all, new, active, blocked)
 *
 * States: loading, error (with retry), empty, data.
 */

const TITLES = {
  orders: {
    all: "All Orders",
    "pending-fulfillment": "Orders Pending Fulfilment",
    today: "Today's Orders",
    delivered: "Delivered Orders",
    "cod-pending": "COD Awaiting Settlement",
    "failed-delivery": "Failed Deliveries",
    cancelled: "Cancelled Orders",
    "refund-pending": "Orders With Refunds Pending",
    "online-paid": "Paid Online Orders",
  },
  inventory: {
    all: "Inventory Rows",
    "low-stock": "Low Stock",
    "out-of-stock": "Out of Stock",
  },
  customers: {
    all: "All Customers",
    new: "New Customers",
    active: "Active Customers",
    blocked: "Blocked Customers",
  },
};

const ORDER_STATUS_ICON = {
  pending: "bg-slate-100 text-slate-700",
  confirmed: "bg-blue-100 text-blue-700",
  processing: "bg-indigo-100 text-indigo-700",
  picking: "bg-purple-100 text-purple-700",
  packed: "bg-violet-100 text-violet-700",
  "ready-for-dispatch": "bg-fuchsia-100 text-fuchsia-700",
  shipped: "bg-cyan-100 text-cyan-700",
  "out-for-delivery": "bg-teal-100 text-teal-700",
  delivered: "bg-emerald-100 text-emerald-700",
  "failed-delivery": "bg-rose-100 text-rose-700",
  cancelled: "bg-slate-200 text-slate-700",
  returned: "bg-orange-100 text-orange-700",
};

const PAYMENT_STATUS_ICON = {
  pending: "bg-amber-100 text-amber-700",
  paid: "bg-emerald-100 text-emerald-700",
  failed: "bg-rose-100 text-rose-700",
  "refund-pending": "bg-orange-100 text-orange-700",
  refunded: "bg-slate-200 text-slate-700",
  collected: "bg-emerald-100 text-emerald-700",
};

export default function AdminDrilldown({ kind }) {
  const { metric = "all" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const { userInfo } = useAuth();

  const page = Number(searchParams.get("page") || 1);
  const search = searchParams.get("search") || "";
  const range = searchParams.get("range") || "today";

  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const title = useMemo(() => TITLES[kind]?.[metric] || "Dashboard Details", [kind, metric]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("limit", "25");
      if (search) params.set("search", search);
      if (kind === "customers" && metric === "new") params.set("range", range);
      const res = await API.get(`/admin/dashboard/${kind}/${metric}?${params}`);
      setData(normalizeDrilldownResponse(res.data));
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load this list");
    } finally {
      setLoading(false);
    }
  }, [kind, metric, page, search, range]);

  useEffect(() => {
    if (!userInfo) {
      navigate("/login");
      return;
    }
    load();
  }, [userInfo, navigate, load]);

  const setParam = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    if (key !== "page") next.delete("page");
    setSearchParams(next);
  };

  const pages = data?.pages || 1;
  const items = Array.isArray(data?.items) ? data.items : [];

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600 inline-flex items-center">
          <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
        </Link>
        <div className="mt-2 mb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
            <p className="mt-1 text-sm text-slate-500">
              Server-side filtered list. {data ? `${data.total} record(s)` : "Loading..."}
              {data?.sum !== undefined ? ` · total ৳ ${money(data.sum)}` : ""}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500"
              placeholder="Search..."
              defaultValue={search}
              onKeyDown={(e) => {
                if (e.key === "Enter") setParam("search", e.target.value.trim());
              }}
            />
            {kind === "customers" && metric === "new" && (
              <select
                className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                value={range}
                onChange={(e) => setParam("range", e.target.value)}
              >
                <option value="today">Today</option>
                <option value="7d">Last 7 days</option>
                <option value="30d">Last 30 days</option>
              </select>
            )}
            <button onClick={load} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              <RefreshCw className={`h-4 w-4 inline ${loading ? "animate-spin" : ""}`} /> Refresh
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <AlertTriangle className="h-4 w-4 inline mr-1" /> {error}{" "}
            <button onClick={load} className="font-semibold underline">Retry</button>
          </div>
        )}

        {loading && (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
            <p className="text-sm text-slate-600">Loading {title.toLowerCase()}...</p>
          </div>
        )}

        {!loading && !error && data && items.length === 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <Inbox className="mx-auto mb-3 h-10 w-10 text-slate-300" />
            <h3 className="text-lg font-bold text-slate-900 mb-1">Nothing here</h3>
            <p className="text-sm text-slate-500">No records match this filter.</p>
          </div>
        )}

        {!loading && !error && data && items.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    {kind === "orders" && (
                      <>
                        <th className="px-5 py-3 text-slate-500 font-semibold">Order #</th>
                        <th className="px-5 py-3 text-slate-500 font-semibold">Customer</th>
                        <th className="px-5 py-3 text-slate-500 font-semibold">Status</th>
                        <th className="px-5 py-3 text-slate-500 font-semibold">Payment</th>
                        <th className="px-5 py-3 text-slate-500 font-semibold text-right">Total</th>
                        <th className="px-5 py-3 text-slate-500 font-semibold">Created</th>
                      </>
                    )}
                    {kind === "inventory" && (
                      <>
                        <th className="px-5 py-3 text-slate-500 font-semibold">Product</th>
                        <th className="px-5 py-3 text-slate-500 font-semibold">Warehouse</th>
                        <th className="px-5 py-3 text-right text-slate-500 font-semibold">Physical</th>
                        <th className="px-5 py-3 text-right text-slate-500 font-semibold">Reserved</th>
                        <th className="px-5 py-3 text-right text-slate-500 font-semibold">Available</th>
                        <th className="px-5 py-3 text-right text-slate-500 font-semibold">Threshold</th>
                      </>
                    )}
                    {kind === "customers" && (
                      <>
                        <th className="px-5 py-3 text-slate-500 font-semibold">Name</th>
                        <th className="px-5 py-3 text-slate-500 font-semibold">Email</th>
                        <th className="px-5 py-3 text-slate-500 font-semibold">Phone</th>
                        <th className="px-5 py-3 text-slate-500 font-semibold">Status</th>
                        <th className="px-5 py-3 text-slate-500 font-semibold">Joined</th>
                      </>
                    )}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {kind === "orders" &&
                    items.map((o) => (
                      <tr key={o._id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-medium text-slate-900">{o.orderNumber}</td>
                        <td className="px-5 py-3 text-slate-600">{o.user?.name || "—"}</td>
                        <td className="px-5 py-3">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${ORDER_STATUS_ICON[o.orderStatus] || "bg-slate-100 text-slate-600"}`}>
                            {o.orderStatus}
                          </span>
                        </td>
                        <td className="px-5 py-3">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${PAYMENT_STATUS_ICON[o.paymentStatus] || "bg-slate-100 text-slate-600"}`}>
                            {o.paymentStatus} · {o.paymentMethod}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {money(o.total)}</td>
                        <td className="px-5 py-3 text-slate-500">{new Date(o.createdAt).toLocaleString("en-BD")}</td>
                      </tr>
                    ))}
                  {kind === "inventory" &&
                    items.map((row) => (
                      <tr key={row._id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-medium text-slate-900">{row.product?.name || "—"}</td>
                        <td className="px-5 py-3 text-slate-600">{row.warehouse?.name || "—"}</td>
                        <td className="px-5 py-3 text-right">{row.physicalStock}</td>
                        <td className="px-5 py-3 text-right">{row.reservedStock}</td>
                        <td className={`px-5 py-3 text-right font-bold ${row.available <= 0 ? "text-rose-600" : row.belowThreshold ? "text-amber-600" : "text-emerald-700"}`}>
                          {row.available}
                        </td>
                        <td className="px-5 py-3 text-right text-slate-500">{row.threshold}</td>
                      </tr>
                    ))}
                  {kind === "customers" &&
                    items.map((c) => (
                      <tr key={c._id} className="hover:bg-slate-50">
                        <td className="px-5 py-3 font-medium text-slate-900">{c.name || "—"}</td>
                        <td className="px-5 py-3 text-slate-600">{c.email}</td>
                        <td className="px-5 py-3 text-slate-600">{c.phone || "—"}</td>
                        <td className="px-5 py-3">
                          <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${c.isBlocked ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}>
                            {c.isBlocked ? "Blocked" : "Active"}
                          </span>
                        </td>
                        <td className="px-5 py-3 text-slate-500">{new Date(c.createdAt).toLocaleDateString("en-BD")}</td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            {pages > 1 && (
              <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3 text-sm">
                <span className="text-slate-500">
                  Page {page} of {pages}
                </span>
                <div className="flex gap-2">
                  <button
                    disabled={page <= 1}
                    onClick={() => setParam("page", String(page - 1))}
                    className="rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    disabled={page >= pages}
                    onClick={() => setParam("page", String(page + 1))}
                    className="rounded-lg border border-slate-300 px-3 py-1 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
