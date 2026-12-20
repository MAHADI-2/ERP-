import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, RefreshCw, X } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "./utils.js";

const STATUS_MAP = {
  draft: "bg-slate-100 text-slate-600",
  "pending-approval": "bg-blue-100 text-blue-700",
  approved: "bg-emerald-100 text-emerald-700",
  "sent-to-supplier": "bg-purple-100 text-purple-700",
  "partially-received": "bg-amber-100 text-amber-700",
  "fully-received": "bg-green-100 text-green-700",
  cancelled: "bg-rose-100 text-rose-700",
};

const getItems = (response) => {
  const payload = response?.data?.data ?? response?.data;
  if (Array.isArray(payload?.items)) return payload.items;
  if (Array.isArray(payload?.data)) return payload.data;
  return Array.isArray(payload) ? payload : [];
};

export default function AdminPurchaseOrders() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const userRole = String(userInfo?.role || "").toLowerCase().replace(/_/g, "-");
  const userId = String(userInfo?._id || userInfo?.id || "");
  const canApproveByRole = ["admin", "super-admin", "business-owner", "branch-manager"].includes(userRole);
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState({ status: "", search: "" });
  const [createOpen, setCreateOpen] = useState(false);
  const [createLoading, setCreateLoading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [approvedRequests, setApprovedRequests] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [poForm, setPoForm] = useState({
    purchaseRequest: "",
    supplier: "",
    expectedDeliveryDate: "",
    notes: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter.status) params.set("status", filter.status);
      if (filter.search) params.set("search", filter.search);
      const { data } = await API.get(`/purchase-orders?${params}`);
      const payload = data?.data ?? data;
      setOrders(Array.isArray(payload?.items) ? payload.items : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load purchase orders");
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

  const submit = async (id) => {
    try {
      await API.post(`/purchase-orders/${id}/submit`);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to submit PO");
    }
  };

  const approve = async (id) => {
    try {
      await API.post(`/purchase-orders/${id}/approve`);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to approve PO");
    }
  };

  const send = async (id) => {
    try {
      await API.post(`/purchase-orders/${id}/send`);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to send PO");
    }
  };

  const cancel = async (id) => {
    const reason = prompt("Enter cancellation reason:");
    if (!reason) return;
    try {
      await API.post(`/purchase-orders/${id}/cancel`, { reason });
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to cancel PO");
    }
  };

  const openCreate = async () => {
    setCreateOpen(true);
    setCreateLoading(true);
    setCreateError("");
    try {
      const [requestsResponse, suppliersResponse, ordersResponse] = await Promise.all([
        API.get("/purchase-requests", { params: { status: "approved", limit: 100 } }),
        API.get("/suppliers", { params: { status: "active", limit: 100 } }),
        API.get("/purchase-orders", { params: { limit: 100 } }),
      ]);
      const requests = getItems(requestsResponse);
      const activeSuppliers = getItems(suppliersResponse);
      const existingOrders = getItems(ordersResponse);
      const linkedRequestIds = new Set(
        existingOrders
          .filter((order) => order.status !== "cancelled" && order.purchaseRequest)
          .map((order) => String(order.purchaseRequest?._id || order.purchaseRequest))
      );
      const availableRequests = requests.filter((request) => !linkedRequestIds.has(String(request._id)));
      setApprovedRequests(availableRequests);
      setSuppliers(activeSuppliers);
      const initialRequest = availableRequests[0];
      const preferredSupplierId = initialRequest?.preferredSupplier?._id || initialRequest?.preferredSupplier || "";
      setPoForm({
        purchaseRequest: initialRequest?._id || "",
        supplier: activeSuppliers.some((supplier) => supplier._id === preferredSupplierId)
          ? preferredSupplierId
          : "",
        expectedDeliveryDate: "",
        notes: "",
      });
      if (!requests.length) {
        setCreateError("No approved purchase requests are available to convert into a PO.");
      } else if (!availableRequests.length) {
        setCreateError("All approved purchase requests already have a PO.");
      } else if (!activeSuppliers.length) {
        setCreateError("No active suppliers found. Add or activate a supplier before creating a PO.");
      }
    } catch (err) {
      setCreateError(err.response?.data?.message || err.message || "Unable to load approved requests and suppliers");
    } finally {
      setCreateLoading(false);
    }
  };

  const createPurchaseOrder = async (event) => {
    event.preventDefault();
    const request = approvedRequests.find((item) => item._id === poForm.purchaseRequest);
    if (!request) {
      setCreateError("Select an approved purchase request.");
      return;
    }
    if (!poForm.supplier) {
      setCreateError("Select a supplier.");
      return;
    }
    setCreating(true);
    setCreateError("");
    try {
      await API.post("/purchase-orders", {
        supplier: poForm.supplier,
        purchaseRequest: request._id,
        destinationWarehouse: request.targetWarehouse?._id || request.targetWarehouse,
        items: (request.items || []).map((item) => ({
          product: item.product?._id || item.product,
          productVariant: item.productVariant?._id || item.productVariant || null,
          orderedQuantity: item.quantity,
          unitPurchaseCost: item.expectedPurchasePrice,
        })),
        expectedDeliveryDate: poForm.expectedDeliveryDate || undefined,
        notes: poForm.notes,
      });
      setCreateOpen(false);
      await load();
    } catch (err) {
      setCreateError(err.response?.data?.message || err.message || "Failed to create purchase order");
    } finally {
      setCreating(false);
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading purchase orders...</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Purchase Orders</h1>
            <p className="mt-1 text-sm text-slate-500">Create and manage purchase orders for suppliers.</p>
            <p className="mt-1 text-xs text-slate-500">Submitted POs need approval from an eligible Branch Manager, Business Owner, or Admin. The PO creator and request owner cannot approve.</p>
          </div>
          <button type="button" onClick={openCreate} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 flex items-center gap-2">
            <Plus className="h-4 w-4" /> New PO
          </button>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="grid gap-4 sm:grid-cols-2 mb-6">
          <select className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" value={filter.status} onChange={(e) => setFilter((prev) => ({ ...prev, status: e.target.value }))}>
            <option value="">All Status</option>
            <option value="draft">Draft</option>
            <option value="pending-approval">Pending Approval</option>
            <option value="approved">Approved</option>
            <option value="sent-to-supplier">Sent to Supplier</option>
            <option value="partially-received">Partially Received</option>
            <option value="fully-received">Fully Received</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <input className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" placeholder="Search PO number, supplier..." value={filter.search} onChange={(e) => setFilter((prev) => ({ ...prev, search: e.target.value }))} />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">PO #</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Request</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Supplier</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Total Amount</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-center">Expected Delivery</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Status</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {orders.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-500">No purchase orders found.</td></tr>
              ) : (
                orders.map((o) => {
                  const canSubmit = o.status === "draft";
                  const requesterId = String(o.purchaseRequest?.requestedBy?._id || o.purchaseRequest?.requestedBy || "");
                  const createdById = String(o.createdBy?._id || o.createdBy || "");
                  const canApprove = o.status === "pending-approval"
                    && canApproveByRole
                    && createdById !== userId
                    && requesterId !== userId;
                  const canSend = o.status === "approved";
                  const canCancel = ["draft", "pending-approval"].includes(o.status);
                  return (
                    <tr key={o._id} className="group hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">{o.poNumber}</td>
                      <td className="px-5 py-3 text-slate-600">{o.purchaseRequest?.requestNumber || "—"}</td>
                      <td className="px-5 py-3 text-slate-600">{o.supplierName || "—"}</td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {money(o.totalPurchaseAmount || 0)}</td>
                      <td className="px-5 py-3 text-center text-slate-600">{o.expectedDeliveryDate ? new Date(o.expectedDeliveryDate).toLocaleDateString() : "—"}</td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_MAP[o.status] || "bg-slate-100 text-slate-600"}`}>
                          {o.status.replace(/-/g, " ")}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex gap-1">
                          <Link to={`/staff/purchase-orders/${o._id}`} className="text-xs text-emerald-600 hover:underline font-medium">View</Link>
                          {canSubmit && <button onClick={() => submit(o._id)} className="text-xs text-emerald-600 hover:underline font-medium">Submit</button>}
                          {canApprove && <button onClick={() => approve(o._id)} className="text-xs text-blue-600 hover:underline font-medium">Approve</button>}
                          {canSend && <button onClick={() => send(o._id)} className="text-xs text-purple-600 hover:underline font-medium">Send</button>}
                          {canCancel && <button onClick={() => cancel(o._id)} className="text-xs text-rose-600 hover:underline font-medium">Cancel</button>}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {createOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
            <button type="button" className="fixed inset-0 bg-slate-950/50" aria-label="Close purchase order form" onClick={() => setCreateOpen(false)} />
            <form onSubmit={createPurchaseOrder} className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
              <div className="mb-5 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Create purchase order</h2>
                  <p className="mt-1 text-sm text-slate-500">Create a draft PO from an approved purchase request.</p>
                </div>
                <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">
                  <X className="h-5 w-5" />
                </button>
              </div>
              {createError && <p role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{createError}</p>}
              {createLoading ? (
                <p className="py-8 text-center text-sm text-slate-500">Loading approved requests and suppliers...</p>
              ) : (
                <>
                  <label className="mb-4 block text-sm font-medium text-slate-700">
                    Approved purchase request
                    <select
                      required
                      value={poForm.purchaseRequest}
                      onChange={(event) => setPoForm((current) => ({ ...current, purchaseRequest: event.target.value }))}
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
                    >
                      <option value="">Select an approved request</option>
                      {approvedRequests.map((request) => (
                        <option key={request._id} value={request._id}>
                          {request.requestNumber} — {request.targetWarehouse?.name || "Warehouse"}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="mb-4 block text-sm font-medium text-slate-700">
                    Supplier
                    <select
                      required
                      value={poForm.supplier}
                      onChange={(event) => setPoForm((current) => ({ ...current, supplier: event.target.value }))}
                      className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
                    >
                      <option value="">Select supplier</option>
                      {suppliers.map((supplier) => (
                        <option key={supplier._id} value={supplier._id}>{supplier.name || supplier.companyName}</option>
                      ))}
                    </select>
                  </label>
                  {approvedRequests.find((request) => request._id === poForm.purchaseRequest) && (
                    <div className="mb-4 rounded-xl border border-slate-200 bg-slate-50 p-3">
                      <p className="mb-2 text-sm font-semibold text-slate-700">Requested items</p>
                      {approvedRequests.find((request) => request._id === poForm.purchaseRequest).items?.map((item, index) => (
                        <div key={`${item.product?._id || item.product}-${index}`} className="flex justify-between gap-3 py-1 text-sm text-slate-600">
                          <span>{item.name || item.product?.name || "Product"} · Qty {item.quantity}</span>
                          <span>৳ {money(item.expectedPurchasePrice || 0)} / unit</span>
                        </div>
                      ))}
                    </div>
                  )}
                  <label className="mb-4 block text-sm font-medium text-slate-700">
                    Expected delivery date (optional)
                    <input type="date" value={poForm.expectedDeliveryDate} onChange={(event) => setPoForm((current) => ({ ...current, expectedDeliveryDate: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5" />
                  </label>
                  <label className="mb-5 block text-sm font-medium text-slate-700">
                    Notes (optional)
                    <textarea rows={2} value={poForm.notes} onChange={(event) => setPoForm((current) => ({ ...current, notes: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" />
                  </label>
                  <div className="flex justify-end gap-2">
                    <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">Cancel</button>
                    <button type="submit" disabled={creating || createLoading || !approvedRequests.length || !suppliers.length} className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">
                      {creating ? "Creating..." : "Create draft PO"}
                    </button>
                  </div>
                </>
              )}
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
