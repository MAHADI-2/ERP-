import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, RefreshCw, Save, X, CheckCircle2, Phone, Mail, MapPin, AlertTriangle, Clock } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import {
  FOLLOW_UP_ROLES,
  isFollowUpRole,
  isDeliveryAddressLocked,
  pickDeliveryAddress,
  VEHICLE_LOCK_MESSAGE,
  statusColor,
} from "../../utils/followUpRules.js";

const DELIVERY_FIELDS = ["address", "city", "district", "division", "area", "phone", "email", "name"];

export default function CustomerFollowUp() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const role = String(userInfo?.role || "").toLowerCase().replace(/_/g, "-");

  const [pending, setPending] = useState([]);
  const [completed, setCompleted] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [editingId, setEditingId] = useState(null);
  const [drafts, setDrafts] = useState({});
  const [saving, setSaving] = useState({});
  const [completing, setCompleting] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const [pendingRes, completedRes] = await Promise.all([
        API.get("/orders/follow-up/pending?limit=100"),
        API.get("/orders/follow-up/pending?status=completed&limit=100"),
      ]);
      const pendingPayload = pendingRes.data?.data ?? pendingRes.data;
      const completedPayload = completedRes.data?.data ?? completedRes.data;
      const items = (payload) => (Array.isArray(payload) ? payload : Array.isArray(payload?.items) ? payload.items : []);
      setPending(items(pendingPayload));
      setCompleted(items(completedPayload));
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load follow-up orders");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!userInfo || !isFollowUpRole(userInfo.role)) {
      navigate("/staff/dashboard");
      return;
    }
    load();
  }, [userInfo, navigate, load]);

  const customerName = (order) =>
    order.user?.name || order.shippingAddress?.name || "—";
  const customerPhone = (order) =>
    order.user?.phone || order.shippingAddress?.phone || "—";
  const fieldValue = (order, field) => String(order.shippingAddress?.[field] || "");

  const draftFor = (order) => drafts[order._id] ?? pickDeliveryAddress(order.shippingAddress);

  const updateDraft = (orderId, field, value) => {
    setDrafts((prev) => ({ ...prev, [orderId]: { ...prev[orderId], [field]: value } }));
  };

  const correctAddress = async (order) => {
    setError("");
    setSaving((prev) => ({ ...prev, [order._id]: true }));
    try {
      await API.patch(`/orders/${order._id}/delivery-address`, {
        address: pickDeliveryAddress(drafts[order._id]),
      });
      setMessage(`Delivery address updated for ${order.orderNumber}`);
      setEditingId(null);
      await load();
    } catch (err) {
      const serverMessage = err.response?.data?.message || err.message || "Unable to update the delivery address";
      setError(err.response?.status === 409 ? serverMessage : `Failed to update address: ${serverMessage}`);
    } finally {
      setSaving((prev) => { const { [order._id]: _, ...rest } = prev; return rest; });
    }
  };

  const completeFollowUp = async (order) => {
    setError("");
    setCompleting((prev) => ({ ...prev, [order._id]: true }));
    try {
      await API.patch(`/orders/${order._id}/follow-up/complete`);
      setMessage(`Follow-up completed for ${order.orderNumber}`);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to complete the follow-up");
    } finally {
      setCompleting((prev) => { const { [order._id]: _, ...rest } = prev; return rest; });
    }
  };

  const StatusBadge = ({ orderStatus }) => {
    const color = statusColor(orderStatus);
    const label = String(orderStatus || "").replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
    return (
      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${color.border} ${color.bg} ${color.text}`}>
        {label}
      </span>
    );
  };

  const addressInputs = (order, disabled) => {
    const draft = draftFor(order);
    return (
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 mt-3">
        {DELIVERY_FIELDS.map((field) => (
          <div key={field} className="flex flex-col gap-1">
            <label className="text-xs font-semibold text-slate-500 uppercase">{field.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase())}</label>
            <input
              key={field}
              value={draft[field] ?? fieldValue(order, field)}
              onChange={(e) => updateDraft(order._id, field, e.target.value)}
              disabled={disabled}
              className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500 disabled:bg-slate-50 disabled:text-slate-500"
            />
          </div>
        ))}
      </div>
    );
  };

  const orderRow = (order, section) => {
    const locked = isDeliveryAddressLocked(order.orderStatus);
    const followUpDone = order.followUpStatus === "completed";
    const editing = editingId === order._id;
    const isPending = section === "pending";
    return (
      <tr key={order._id} className="group border-b border-slate-100 hover:bg-slate-50">
        <td className="px-5 py-3 text-sm">
          <div className="font-semibold text-slate-900">{order.orderNumber}</div>
          <div className="text-xs text-slate-500">{order.orderStatus.replace(/-/g, " ")} · {new Date(order.createdAt).toLocaleDateString()}</div>
        </td>
        <td className="px-5 py-3 text-sm">
          {/* Customer profile information — read only, never editable from this page. */}
          <div className="font-medium text-slate-900">{customerName(order)}</div>
          <div className="text-xs text-slate-500">{customerPhone(order)}</div>
          <p className="text-xs text-slate-400 mt-1">Profile address is managed on the Customers page, not here.</p>
        </td>
        <td className="px-5 py-3 text-sm">
          {editing && isPending ? (
            <>
              {addressInputs(order, false)}
              <div className="mt-3 flex gap-2">
                <button type="button" disabled={saving[order._id]} onClick={() => correctAddress(order)} className="rounded-lg bg-[#0b132b] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[#111827]">
                  {saving[order._id] ? "Saving..." : "Save"}
                </button>
                <button type="button" onClick={() => setEditingId(null)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">
                  Cancel
                </button>
              </div>
            </>
          ) : (
            <>
              {DELIVERY_FIELDS.map((field) => (
                <div key={field} className="text-sm text-slate-600 truncate" title={`${field}: ${fieldValue(order, field)}`}>
                  {fieldValue(order, field) || "—"}
                </div>
              ))}
              {!followUpDone && isPending && !locked && (
                <button type="button" onClick={() => { setDrafts((prev) => ({ ...prev, [order._id]: pickDeliveryAddress(order.shippingAddress) })); setEditingId(order._id); }}
                  className="mt-2 inline-flex items-center gap-1 rounded border border-emerald-200 bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 hover:border-emerald-300">
                  <MapPin className="h-3 w-3" /> Correct delivery address
                </button>
              )}
              {!followUpDone && isPending && locked && (
                <p className="mt-2 text-xs text-rose-700 font-medium">{VEHICLE_LOCK_MESSAGE}</p>
              )}
            </>
          )}
        </td>
        <td className="px-5 py-3 text-sm"><StatusBadge orderStatus={order.orderStatus} /></td>
        <td className="px-5 py-3 text-sm">
          {followUpDone ? (
            <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold border border-emerald-100 bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-3 w-3" /> Completed
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold border border-amber-100 bg-amber-50 text-amber-700">
              <Clock className="h-3 w-3" /> Pending
            </span>
          )}
        </td>
        <td className="px-5 py-3 text-sm">
          {isPending && !followUpDone && !locked ? (
            <button type="button" disabled={completing[order._id]} onClick={() => completeFollowUp(order)}
              className="rounded-lg bg-[#0b132b] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50 disabled:cursor-not-allowed hover:bg-[#111827]">
              {completing[order._id] ? "Completing..." : "Complete follow-up"}
            </button>
          ) : followUpDone ? (
            <span className="text-xs text-slate-400">Follow-up done</span>
          ) : (
            <span className="text-xs text-rose-500">Locked: vehicle loaded</span>
          )}
        </td>
      </tr>
    );
  };

  const section = (title, items, kind, empty) => (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
      <div className="border-b border-slate-100 bg-slate-50 px-5 py-3">
        <h3 className="text-sm font-bold text-slate-900">{title}</h3>
        <p className="text-xs text-slate-500">Orders that {kind === "pending" ? "still need a follow-up call" : "already received a completed follow-up"}.</p>
      </div>
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50">
          <tr>
            <th className="px-5 py-3 text-slate-500 font-semibold text-left">Order</th>
            <th className="px-5 py-3 text-slate-500 font-semibold text-left">Customer (read-only)</th>
            <th className="px-5 py-3 text-slate-500 font-semibold text-left">Delivery address for this order</th>
            <th className="px-5 py-3 text-slate-500 font-semibold text-left">Order status</th>
            <th className="px-5 py-3 text-slate-500 font-semibold text-left">Follow-up</th>
            <th className="px-5 py-3 text-slate-500 font-semibold text-left">Action</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {items.length === 0 ? (
            <tr><td colSpan={6} className="px-5 py-12 text-center text-slate-500">{empty}</td></tr>
          ) : (
            items.map((order) => orderRow(order, kind))
          )}
        </tbody>
      </table>
    </div>
  );

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-slate-600">Loading follow-up orders…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/staff/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Customer Follow-up</h1>
            <p className="text-sm text-slate-500">Verify and correct delivery addresses by phone before the product is loaded into the delivery vehicle.</p>
          </div>
          <Link to="/staff/orders/create" className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b132b] px-4 py-2 text-sm font-semibold text-white hover:bg-[#111827]">
            <Phone className="h-4 w-4" /> Create Order
          </Link>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
        {message && <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>}

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {section("Pending follow-ups", pending, "pending", "No orders are waiting for follow-up. Newly created orders appear here automatically.")}
          {section("Completed follow-ups", completed, "completed", "No completed follow-ups yet. Completed follow-ups never reappear here.")}
        </div>

        <div className="mt-8 rounded-xl border border-slate-200 bg-slate-50 p-4">
          <p className="text-xs font-semibold text-slate-500 uppercase">How address correction works</p>
          <ul className="mt-2 space-y-1 text-sm text-slate-600 list-disc pl-5">
            <li>The customer's name and permanent/profile address are read-only on this page and are never edited here.</li>
            <li>Correcting a delivery address saves only against that order — the customer profile is never changed.</li>
            <li>Address correction is allowed only until the product is loaded into the delivery vehicle (order status <code className="font-mono">shipped</code> or later).</li>
            <li>Once loaded, the address is locked in the backend as well as the frontend.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
