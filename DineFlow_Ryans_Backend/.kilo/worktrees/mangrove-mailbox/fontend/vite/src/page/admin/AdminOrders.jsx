import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, RefreshCw, Phone } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { getOrderActionOptions } from "./orderActionOptions.js";

const STATUS_ORDER = ["pending", "confirmed", "processing", "picking", "packed", "ready-for-dispatch", "shipped", "out-for-delivery", "failed-delivery", "delivered", "cancelled", "returned", "refunded"];

const STATUS_COLORS = {
  pending: { bg: "bg-blue-50", text: "text-blue-600", border: "border-blue-200" },
  confirmed: { bg: "bg-indigo-50", text: "text-indigo-600", border: "border-indigo-200" },
  processing: { bg: "bg-blue-50", text: "text-blue-600", border: "border-blue-200" },
  picking: { bg: "bg-amber-50", text: "text-amber-600", border: "border-amber-200" },
  packed: { bg: "bg-amber-50", text: "text-amber-600", border: "border-amber-200" },
  "ready-for-dispatch": { bg: "bg-amber-50", text: "text-amber-600", border: "border-amber-200" },
  shipped: { bg: "bg-emerald-50", text: "text-emerald-600", border: "border-emerald-200" },
  "out-for-delivery": { bg: "bg-emerald-50", text: "text-emerald-700", border: "border-emerald-200" },
  delivered: { bg: "bg-emerald-100", text: "text-emerald-800", border: "border-emerald-200" },
  "failed-delivery": { bg: "bg-rose-50", text: "text-rose-600", border: "border-rose-200" },
  cancelled: { bg: "bg-slate-100", text: "text-slate-500", border: "border-slate-200" },
  returned: { bg: "bg-slate-100", text: "text-slate-500", border: "border-slate-200" },
  refunded: { bg: "bg-slate-100", text: "text-slate-500", border: "border-slate-200" },
};

const statusBadge = (_status) => {
  const color = STATUS_COLORS[_status] || STATUS_COLORS.pending;
  return `${color.bg} ${color.text} ${color.border}`;
};

export default function AdminOrders() {
  const { userInfo } = useAuth();
  const orderActions = getOrderActionOptions(userInfo?.role);
  const showOrderActions = orderActions.length > 0;
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState({ status: "", search: "" });
  const [saving, setSaving] = useState({});

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter.status) params.set("status", filter.status);
      if (filter.search) params.set("search", filter.search);
      params.set("limit", "100");
      const response = await API.get(`/orders/admin/all?${params}`);
      const data = response.data;
      const ordersList = data?.orders ?? data?.data ?? (Array.isArray(data) ? data : []);
      setOrders(Array.isArray(ordersList) ? ordersList : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load orders");
    } finally {
      setLoading(false);
    }
  }, [filter.status, filter.search]);

  useEffect(() => {
    const role = String(userInfo?.role || "").toLowerCase();
    if (!userInfo || role === "user" || role === "customer") {
      navigate(role === "user" || role === "customer" ? "/" : "/login");
      return;
    }
    loadOrders();
  }, [userInfo, navigate, loadOrders]);

  const updateStatus = async (id, status) => {
    setSaving((prev) => ({ ...prev, [id]: true }));
    try {
      await API.patch(`/orders/${id}/status`, { status, note: `Updated to ${status}` });
      await loadOrders();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to update status");
    } finally {
      setSaving((prev) => { const { [id]: _, ...rest } = prev; return rest; });
    }
  };

  const collectCod = async (id) => {
    setSaving((prev) => ({ ...prev, [id]: true }));
    try {
      await API.post(`/orders/${id}/collect-cod`);
      await loadOrders();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to collect COD payment");
    } finally {
      setSaving((prev) => { const { [id]: _, ...rest } = prev; return rest; });
    }
  };

  const payOnline = async (id) => {
    setSaving((prev) => ({ ...prev, [id]: true }));
    try {
      const { data } = await API.post(`/orders/${id}/pay`);
      const gatewayUrl = data?.data?.gatewayUrl ?? data?.gatewayUrl;
      if (!gatewayUrl) throw new Error("The payment gateway did not return a checkout URL");
      window.location.replace(gatewayUrl);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to start online payment");
      setSaving((prev) => { const { [id]: _, ...rest } = prev; return rest; });
    }
  };

  const moneyFmt = (n) => Number(n || 0).toLocaleString("en-BD");

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading orders...</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Order Management</h1>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
            <input
              className="w-full sm:w-64 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              placeholder="Search order number..."
              value={filter.search}
              onChange={(e) => setFilter((prev) => ({ ...prev, search: e.target.value }))}
            />
            <select
              className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              value={filter.status}
              onChange={(e) => setFilter((prev) => ({ ...prev, status: e.target.value }))}
            >
              <option value="">All Status</option>
              {STATUS_ORDER.map((s) => <option key={s} value={s}>{s.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())}</option>)}
            </select>
          </div>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Order</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Customer</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">District</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Address</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Date</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Status</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Payment</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Total</th>
                {showOrderActions && <th className="px-5 py-3 text-slate-500 font-semibold">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.length === 0 ? (
                <tr>
                  <td colSpan={showOrderActions ? 9 : 8} className="px-5 py-10 text-center text-slate-500">
                    <p>No orders found{filter.status ? ` with status ${filter.status.replace(/-/g, " ")}.` : "."}</p>
                    {filter.status && (
                      <button
                        type="button"
                        onClick={() => setFilter((prev) => ({ ...prev, status: "" }))}
                        className="mt-2 text-sm font-semibold text-emerald-700 hover:underline"
                      >
                        Show all statuses
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                orders.map((order) => (
                  <tr key={order._id} className="group hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <div className="font-semibold text-slate-900">{order.orderNumber}</div>
                      <div className="text-xs text-slate-500">{new Date(order.createdAt).toLocaleDateString("en-BD")}</div>
                    </td>
                    <td className="px-5 py-3">
                      <div className="font-medium text-slate-900">{order.shippingAddress?.name || order.user?.name || "—"}</div>
                      <div className="text-xs text-slate-500">{order.shippingAddress?.phone || order.user?.phone || "—"}</div>
                    </td>
                    <td className="px-5 py-3 text-slate-600 text-sm">{order.shippingAddress?.district || "—"}</td>
                    <td className="px-5 py-3 text-slate-600 text-sm">
                      {order.shippingAddress ? [
                        order.shippingAddress.address || order.shippingAddress.street,
                        order.shippingAddress.city,
                        order.shippingAddress.division,
                        order.shippingAddress.postalCode
                      ].filter(Boolean).join(", ") : "—"}
                    </td>
                    <td className="px-5 py-3 text-slate-600">{new Date(order.createdAt).toLocaleDateString("en-BD")}</td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold capitalize ${statusBadge(order.orderStatus)}`}>
                        {order.orderStatus.replace(/-/g, " ")}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <div className="text-slate-900">{order.paymentMethod}</div>
                      <div className="text-xs text-slate-500 capitalize">{order.paymentStatus}</div>
                      {order.paymentMethod === "COD" && order.orderStatus === "delivered" && order.paymentStatus !== "collected" && (
                        <button
                          onClick={() => collectCod(order._id)}
                          disabled={saving[order._id]}
                          className="mt-2 inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 hover:border-emerald-300 disabled:opacity-50"
                        >
                          <Phone className="h-3 w-3" /> Collect COD
                        </button>
                      )}
                      {["ONLINE", "SSLCOMMERZ", "EMI"].includes(order.paymentMethod)
                        && order.paymentStatus !== "paid"
                        && !["cancelled", "delivered"].includes(order.orderStatus)
                        && String(order.user?._id || order.user) === String(userInfo?.id || userInfo?._id)
                        && (
                          <button
                            onClick={() => payOnline(order._id)}
                            disabled={saving[order._id]}
                            className="mt-2 block rounded border border-blue-200 bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700 hover:border-blue-300 disabled:opacity-50"
                          >
                            {saving[order._id] ? "Opening payment..." : "Pay Online"}
                          </button>
                        )}
                    </td>
                    <td className="px-5 py-3 text-right font-medium text-slate-90">৳ {moneyFmt(order.total)}</td>
                    {showOrderActions && (
                      <td className="px-5 py-3">
                        <select
                          value=""
                          onChange={(e) => updateStatus(order._id, e.target.value)}
                          disabled={saving[order._id]}
                          className="rounded border border-slate-300 bg-white px-2 py-1 text-xs outline-none focus:border-emerald-500 disabled:opacity-50"
                          aria-label={`Actions for order ${order.orderNumber}`}
                        >
                          <option value="" disabled>Update status</option>
                          {orderActions
                            .filter((action) => action.value !== order.orderStatus)
                            .map((action) => (
                              <option key={action.value} value={action.value}>{action.label}</option>
                            ))}
                        </select>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
