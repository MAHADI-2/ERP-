import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, RefreshCw, AlertTriangle } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useWorkspace } from "../../context/WorkspaceContext";
import { money } from "./utils.js";
import { buildShipmentPayload, extractApiList } from "./shipmentForm.js";

const STATUS_MAP = {
  booked: "bg-slate-100 text-slate-600",
  "picked-up": "bg-cyan-100 text-cyan-700",
  "in-transit": "bg-blue-100 text-blue-700",
  "out-for-delivery": "bg-purple-100 text-purple-700",
  delivered: "bg-emerald-100 text-emerald-700",
  "failed-delivery": "bg-rose-100 text-rose-700",
  cancelled: "bg-slate-100 text-slate-600",
  returned: "bg-rose-100 text-rose-700",
};

const INITIAL_CREATE_FORM = {
  orderId: "",
  courierProviderId: "",
  trackingNumber: "",
  codAmountExpected: "0",
};

export default function AdminShipments() {
  const { userInfo } = useAuth();
  const { permissions } = useWorkspace();
  const canAssignShipment = permissions.includes("shipment.assign");
  const navigate = useNavigate();
  const [shipments, setShipments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState({ status: "", search: "" });
  const [createOpen, setCreateOpen] = useState(false);
  const [createForm, setCreateForm] = useState(INITIAL_CREATE_FORM);
  const [packedOrders, setPackedOrders] = useState([]);
  const [courierProviders, setCourierProviders] = useState([]);
  const [optionsLoading, setOptionsLoading] = useState(false);
  const [providerLoadError, setProviderLoadError] = useState("");
  const [createError, setCreateError] = useState("");
  const [createSaving, setCreateSaving] = useState(false);
  const [failureShipment, setFailureShipment] = useState(null);
  const [failureReason, setFailureReason] = useState("");
  const [statusSavingId, setStatusSavingId] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter.status) params.set("status", filter.status);
      if (filter.search) params.set("search", filter.search);
      const response = await API.get(`/shipments?${params}`);
      setShipments(extractApiList(response));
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

  const openCreateForm = async () => {
    setCreateOpen(true);
    setCreateError("");
    setProviderLoadError("");
    setOptionsLoading(true);
    setCreateForm(INITIAL_CREATE_FORM);

    const [ordersResult, providersResult] = await Promise.allSettled([
      API.get("/orders/admin/all?status=packed&limit=100"),
      API.get("/couriers?isActive=true&limit=100"),
    ]);

    if (ordersResult.status === "fulfilled") {
      const orders = extractApiList(ordersResult.value, ["orders"])
        .filter((order) => order?.orderStatus === "packed");
      setPackedOrders(orders);
    } else {
      setPackedOrders([]);
      setCreateError(
        ordersResult.reason?.response?.data?.message ||
        ordersResult.reason?.message ||
        "Unable to load packed orders."
      );
    }

    if (providersResult.status === "fulfilled") {
      setCourierProviders(
        extractApiList(providersResult.value).filter((provider) => provider?.isActive !== false)
      );
    } else {
      setCourierProviders([]);
      setProviderLoadError(
        providersResult.reason?.response?.data?.message ||
        providersResult.reason?.message ||
        "Courier providers are unavailable; you can still book manually."
      );
    }
    setOptionsLoading(false);
  };

  const updateStatus = async (shipment, status, note) => {
    setError("");
    setStatusSavingId(shipment._id);
    try {
      await API.patch(`/shipments/${shipment._id}/status`, { status, note });
      setFailureShipment(null);
      setFailureReason("");
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to update shipment status");
    } finally {
      setStatusSavingId("");
    }
  };

  const createShipment = async (event) => {
    event.preventDefault();
    setCreateError("");
    try {
      const payload = buildShipmentPayload(createForm, packedOrders);
      setCreateSaving(true);
      await API.post("/shipments", payload);
      setCreateOpen(false);
      setCreateForm(INITIAL_CREATE_FORM);
      await load();
    } catch (err) {
      setCreateError(err.response?.data?.message || err.message || "Unable to create shipment.");
    } finally {
      setCreateSaving(false);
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

  const selectedOrder = packedOrders.find((order) => String(order._id) === String(createForm.orderId));
  const existingOrderIds = new Set(
    shipments.map((shipment) => String(shipment.order?._id || shipment.order || ""))
  );
  const availableOrders = packedOrders.filter((order) => !existingOrderIds.has(String(order._id)));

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
          {canAssignShipment && (
            <button type="button" onClick={openCreateForm} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 flex items-center gap-2">
              <Plus className="h-4 w-4" /> New Shipment
            </button>
          )}
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="grid gap-4 sm:grid-cols-2 mb-6">
          <select aria-label="Filter shipments by status" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" value={filter.status} onChange={(e) => setFilter((prev) => ({ ...prev, status: e.target.value }))}>
            <option value="">All Status</option>
            <option value="booked">Booked</option>
            <option value="picked-up">Picked up</option>
            <option value="in-transit">In Transit</option>
            <option value="out-for-delivery">Out for Delivery</option>
            <option value="delivered">Delivered</option>
            <option value="failed-delivery">Failed Delivery</option>
            <option value="cancelled">Cancelled</option>
            <option value="returned">Returned</option>
          </select>
          <input aria-label="Search shipments" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" placeholder="Search shipment, order, tracking..." value={filter.search} onChange={(e) => setFilter((prev) => ({ ...prev, search: e.target.value }))} />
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
                shipments.map((shipment) => {
                  const order = shipment.order && typeof shipment.order === "object" ? shipment.order : null;
                  const codDue = shipment.codAmountExpected > 0 && shipment.codAmountCollected < shipment.codAmountExpected;
                  const status = shipment.status || "booked";
                  const busy = statusSavingId === shipment._id;
                  return (
                    <tr key={shipment._id} className="group hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">{shipment.shipmentNumber || "—"}</td>
                      <td className="px-5 py-3 text-slate-600">
                        {order?._id ? (
                          <Link to={`/admin/orders/${order._id}`} className="hover:underline font-medium">{order.orderNumber || shipment.orderNumber || "Order"}</Link>
                        ) : (shipment.orderNumber || "—")}
                      </td>
                      <td className="px-5 py-3 text-slate-600">{shipment.courierProviderName || "Manual"}</td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">
                        {shipment.trackingNumber || <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {money(shipment.codAmountExpected || 0)}</td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">
                        {shipment.codAmountCollected > 0 ? `৳ ${money(shipment.codAmountCollected)}` : <span className="text-slate-400">—</span>}
                      </td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_MAP[status] || "bg-slate-100 text-slate-600"}`}>
                          {status.replace(/-/g, " ")}
                        </span>
                        {status === "failed-delivery" && shipment.failureReason && (
                          <p className="mt-1 max-w-48 text-xs text-rose-700">{shipment.failureReason}</p>
                        )}
                        {codDue && shipment.paymentMethod === "COD" && (
                          <span className="ml-1 inline-flex items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-xs text-amber-700">
                            <AlertTriangle className="h-3 w-3" /> COD due
                          </span>
                        )}
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap gap-2">
                          <Link to={`/admin/shipments/${shipment._id}`} className="text-xs text-emerald-600 hover:underline font-medium">View</Link>
                          {status === "booked" && (
                            <button type="button" disabled={busy} onClick={() => updateStatus(shipment, "picked-up", "Shipment picked up")} className="text-xs text-cyan-700 hover:underline font-medium disabled:opacity-50">Picked up</button>
                          )}
                          {status === "picked-up" && (
                            <button type="button" disabled={busy} onClick={() => updateStatus(shipment, "in-transit", "Shipment is in transit")} className="text-xs text-blue-600 hover:underline font-medium disabled:opacity-50">In transit</button>
                          )}
                          {["in-transit", "out-for-delivery"].includes(status) && (
                            <>
                              <button type="button" disabled={busy} onClick={() => updateStatus(shipment, "delivered", "Shipment delivered")} className="text-xs text-emerald-600 hover:underline font-medium disabled:opacity-50">Delivered</button>
                              <button type="button" disabled={busy} onClick={() => { setFailureShipment(shipment); setFailureReason(""); }} className="text-xs text-rose-600 hover:underline font-medium disabled:opacity-50">Failed</button>
                            </>
                          )}
                          {shipment.codAmountExpected > 0 && shipment.paymentMethod === "COD" && (
                            <button type="button" onClick={() => collectCOD(shipment._id, shipment.codAmountCollected, shipment.codAmountExpected)} className="text-xs text-emerald-600 hover:underline font-medium">Collect COD</button>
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

      {createOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 px-4 py-6">
          <form onSubmit={createShipment} className="w-full max-w-xl rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-slate-900">New Shipment</h2>
              <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-100">Close</button>
            </div>
            {createError && <p role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{createError}</p>}
            {providerLoadError && <p className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">{providerLoadError}</p>}
            {optionsLoading ? (
              <p className="py-8 text-center text-sm text-slate-500">Loading packed orders and couriers...</p>
            ) : (
              <>
                <label className="mb-4 block text-sm font-medium text-slate-700">
                  Packed order
                  <select required value={createForm.orderId} onChange={(event) => {
                    const orderId = event.target.value;
                    const order = packedOrders.find((item) => String(item._id) === String(orderId));
                    setCreateForm((current) => ({
                      ...current,
                      orderId,
                      codAmountExpected: order?.paymentMethod === "COD" ? String(order.total ?? 0) : "0",
                    }));
                  }} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5">
                    <option value="">Select a packed order</option>
                    {availableOrders.map((order) => (
                      <option key={order._id} value={order._id}>
                        {order.orderNumber || order._id} · {order.paymentMethod || "Order"} · ৳ {money(order.total || 0)}
                      </option>
                    ))}
                  </select>
                  {!availableOrders.length && <span className="mt-1 block text-xs text-amber-700">No packed orders are available to ship.</span>}
                </label>

                <label className="mb-4 block text-sm font-medium text-slate-700">
                  Courier provider
                  <select value={createForm.courierProviderId} onChange={(event) => setCreateForm((current) => ({ ...current, courierProviderId: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5">
                    <option value="">Manual courier</option>
                    {courierProviders.map((provider) => (
                      <option key={provider._id} value={provider._id}>{provider.displayName || provider.name}</option>
                    ))}
                  </select>
                </label>

                <label className="mb-4 block text-sm font-medium text-slate-700">
                  Tracking number
                  <input value={createForm.trackingNumber} onChange={(event) => setCreateForm((current) => ({ ...current, trackingNumber: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" placeholder="Optional for manual courier" />
                </label>

                <label className="mb-6 block text-sm font-medium text-slate-700">
                  COD expected amount
                  <input type="number" min="0" step="0.01" value={createForm.codAmountExpected} onChange={(event) => setCreateForm((current) => ({ ...current, codAmountExpected: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" />
                </label>
                {selectedOrder && !selectedOrder.warehouse && <p role="alert" className="mb-4 text-sm text-rose-700">The selected order has no warehouse assigned and cannot be shipped.</p>}
                <div className="flex justify-end gap-2">
                  <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">Cancel</button>
                  <button type="submit" disabled={createSaving || optionsLoading || !availableOrders.length || !selectedOrder?.warehouse} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                    {createSaving ? "Creating..." : "Create shipment"}
                  </button>
                </div>
              </>
            )}
          </form>
        </div>
      )}

      {failureShipment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 px-4 py-6">
          <form onSubmit={(event) => {
            event.preventDefault();
            const reason = failureReason.trim();
            if (!reason) return;
            updateStatus(failureShipment, "failed-delivery", reason);
          }} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">Record failed delivery</h2>
            <label className="mt-4 block text-sm font-medium text-slate-700">
              Failure reason
              <textarea required value={failureReason} onChange={(event) => setFailureReason(event.target.value)} className="mt-1 min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2.5" />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setFailureShipment(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">Cancel</button>
              <button type="submit" disabled={!failureReason.trim() || statusSavingId === failureShipment._id} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save failure</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
