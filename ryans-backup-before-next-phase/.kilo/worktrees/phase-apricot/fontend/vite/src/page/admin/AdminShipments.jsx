import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, RefreshCw, Search, Truck, ShieldAlert, Package, Phone, Clock, AlertTriangle } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "./utils.js";

const STATUS_MAP = {
  booked: "bg-slate-100 text-slate-600",
  "in-transit": "bg-blue-100 text-blue-700",
  "out-for-delivery": "bg-purple-100 text-purple-700",
  delivered: "bg-emerald-100 text-emerald-700",
  "failed-delivery": "bg-rose-100 text-rose-700",
  cancelled: "bg-slate-100 text-slate-600",
  returned: "bg-rose-100 text-rose-700",
};

export default function AdminShipments() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [shipments, setShipments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState({ status: "", search: "" });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter.status) params.set("status", filter.status);
      if (filter.search) params.set("search", filter.search);
      const { data } = await API.get(`/shipments?${params}`);
      setShipments(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load shipments");
    } finally {
      setLoading(false);
    }
  }, [filter.status, filter.search]);

  useEffect(() => {
    if (!userInfo) {
      navigate("/login");
      return;
    }
    load();
  }, [userInfo, navigate, load]);

  const updateStatus = async (id, status) => {
    try {
      await API.patch(`/shipments/${id}/status`, { status, note: `Updated to ${status}` });
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to update shipment status");
    }
  };

  const collectCOD = async (id, currentCollected, expected) => {
    const amount = prompt(`Enter COD amount collected (expected: ৳ ${money(expected)}):`);
    if (amount === null) return;
    const parsed = Number(amount);
    if (!Number.isFinite(parsed) || parsed < 0) {
      setError("Invalid amount");
      return;
    }
    try {
      await API.post(`/shipments/${id}/cod-collect`, { amountCollected: parsed, settlementStatus: "pending" });
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to record COD collection");
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading shipments...</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Shipment Tracking</h1>
            <p className="mt-1 text-sm text-slate-500">Manage courier shipments and delivery tracking.</p>
          </div>
          <Link to="#" className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 flex items-center gap-2">
            <Plus className="h-4 w-4" /> New Shipment
          </Link>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="grid gap-4 sm:grid-cols-2 mb-6">
          <select className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" value={filter.status} onChange={(e) => setFilter((prev) => ({ ...prev, status: e.target.value }))}>
            <option value="">All Status</option>
            <option value="booked">Booked</option>
            <option value="in-transit">In Transit</option>
            <option value="out-for-delivery">Out for Delivery</option>
            <option value="delivered">Delivered</option>
            <option value="failed-delivery">Failed Delivery</option>
            <option value="cancelled">Cancelled</option>
            <option value="returned">Returned</option>
          </select>
          <input className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" placeholder="Search shipment, order, tracking..." value={filter.search} onChange={(e) => setFilter((prev) => ({ ...prev, search: e.target.value }))} />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Shipment #</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Order #</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Courier</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Tracking</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">COD Expected</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">COD Collected</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Status</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shipments.length === 0 ? (
                <tr><td colSpan={8} className="px-5 py-10 text-center text-slate-500">No shipments found.</td></tr>
              ) : (
                shipments.map((s) => {
                  const codDue = s.codAmountExpected > 0 && s.codAmountCollected < s.codAmountExpected;
                  return (
                    <tr key={s._id} className="group hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">{s.shipmentNumber}</td>
                      <td className="px-5 py-3 text-slate-600">
                        <Link to={`/admin/orders/${s.order._id}`} className="hover:underline font-medium">{s.orderNumber}</Link>
                      </td>
                      <td className="px-5 py-3 text-slate-600">{s.courierProviderName || "—"}</td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">
                        {s.trackingNumber || <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {money(s.codAmountExpected || 0)}</td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">
                        {s.codAmountCollected > 0 ? `৳ ${money(s.codAmountCollected)}` : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_MAP[s.status] || "bg-slate-100 text-slate-600"}`}>
                          {s.status.replace(/-/g, " ")}
                        </span>
                        {codDue && s.paymentMethod === "COD" && (
                          <span className="ml-1 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-700">
                            <AlertTriangle className="h-3 w-3" /> COD due
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex gap-1">
                          <Link to={`/admin/shipments/${s._id}`} className="text-xs text-emerald-600 hover:underline font-medium">View</Link>
                          {s.status === "booked" && (
                            <button onClick={() => updateStatus(s._id, "in-transit")} className="text-xs text-blue-600 hover:underline font-medium">In Transit</button>
                          )}
                          {s.status === "in-transit" && (
                            <button onClick={() => updateStatus(s._id, "out-for-delivery")} className="text-xs text-purple-600 hover:underline font-medium">Out for Delivery</button>
                          )}
                          {s.status === "out-for-delivery" && (
                            <button onClick={() => updateStatus(s._id, "delivered")} className="text-xs text-emerald-600 hover:underline font-medium">Delivered</button>
                          )}
                          {s.codAmountExpected > 0 && s.paymentMethod === "COD" && (
                            <button onClick={() => collectCOD(s._id, s.codAmountCollected, s.codAmountExpected)} className="text-xs text-emerald-600 hover:underline font-medium">Collect COD</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
