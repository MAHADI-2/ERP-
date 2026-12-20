import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, RefreshCw, Users } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useWorkspace } from "../../context/WorkspaceContext";
import { money } from "./utils.js";

const STATUS_MAP = {
  draft: "bg-slate-100 text-slate-600",
  submitted: "bg-blue-100 text-blue-700",
  approved: "bg-emerald-100 text-emerald-700",
  rejected: "bg-rose-100 text-rose-700",
};

export default function AdminPurchaseRequests() {
  const { userInfo } = useAuth();
  const { permissions } = useWorkspace();
  const navigate = useNavigate();
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState({ status: "", search: "" });
  const [modalOpen, setModalOpen] = useState(false);
  const [delegateModalOpen, setDelegateModalOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [delegatesLoading, setDelegatesLoading] = useState(false);
  const [delegateError, setDelegateError] = useState("");
  const [employees, setEmployees] = useState([]);
  const [selectedDelegateIds, setSelectedDelegateIds] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [products, setProducts] = useState([]);
  const [formError, setFormError] = useState("");
  const [form, setForm] = useState({
    targetWarehouse: "",
    product: "",
    quantity: "1",
    expectedPurchasePrice: "",
    reason: "",
    notes: "",
  });
  const canCreate = permissions.includes("purchase.create");
  const role = (userInfo?.role || "").toLowerCase().replace(/_/g, "-");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter.status) params.set("status", filter.status);
      if (filter.search) params.set("search", filter.search);
      const { data } = await API.get(`/purchase-requests?${params}`);
      const payload = data?.data ?? data;
      setRequests(
        Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.items)
            ? payload.items
            : Array.isArray(payload?.data)
              ? payload.data
              : []
      );
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load purchase requests");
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

  useEffect(() => {
    if (!modalOpen) return;
    let active = true;
    const loadFormOptions = async () => {
      setFormError("");
      try {
        const [warehouseRes, productRes] = await Promise.all([
          API.get("/regions/warehouses", { params: { isActive: true } }),
          API.get("/products", { params: { limit: 100 } }),
        ]);
        const warehousePayload = warehouseRes.data?.data ?? warehouseRes.data;
        const productPayload = productRes.data?.data ?? productRes.data;
        const warehouseItems = Array.isArray(warehousePayload) ? warehousePayload : warehousePayload?.items;
        const productItems = Array.isArray(productPayload?.products) ? productPayload.products : productPayload?.items;
        if (!Array.isArray(warehouseItems)) throw new Error("Warehouse list response is invalid");
        if (!Array.isArray(productItems)) throw new Error("Product list response is invalid");
        if (active) {
          setWarehouses(warehouseItems);
          setProducts(productItems);
          setForm((current) => ({
            ...current,
            targetWarehouse: current.targetWarehouse || warehouseItems[0]?._id || "",
            product: current.product || productItems[0]?._id || "",
          }));
          if (!warehouseItems.length) {
            setFormError("No warehouse is assigned to your account. Ask an administrator to assign your branch or warehouse.");
          } else if (!productItems.length) {
            setFormError("No active products are available for purchase requests.");
          }
        }
      } catch (err) {
        if (active) setFormError(err.response?.data?.message || err.message || "Unable to load warehouse and product options");
      }
    };
    loadFormOptions();
    return () => { active = false; };
  }, [modalOpen]);

  const submit = async (id) => {
    try {
      await API.post(`/purchase-requests/${id}/submit`);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to submit request");
    }
  };

  const approve = async (id) => {
    try {
      await API.post(`/purchase-requests/${id}/approve`);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to approve request");
    }
  };

  const reject = async (id) => {
    const reason = prompt("Enter rejection reason:");
    if (!reason) return;
    try {
      await API.post(`/purchase-requests/${id}/reject`, { reason });
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to reject request");
    }
  };

  const openDelegates = async () => {
    setDelegateModalOpen(true);
    setDelegatesLoading(true);
    setDelegateError("");
    try {
      const [employeeRes, delegateRes] = await Promise.all([
        API.get("/employees?limit=100"),
        API.get("/purchase-requests/delegates"),
      ]);
      const employeePayload = employeeRes.data?.data ?? employeeRes.data;
      const delegatePayload = delegateRes.data?.data ?? delegateRes.data;
      const employeeItems = Array.isArray(employeePayload?.items) ? employeePayload.items : [];
      const delegateItems = Array.isArray(delegatePayload) ? delegatePayload : [];
      setEmployees(employeeItems.filter((employee) =>
        employee.status === "active" && !employee.isBlocked &&
        !["admin", "business-owner"].includes(String(employee.role || "").toLowerCase())
      ));
      setSelectedDelegateIds(delegateItems.map((delegate) => String(delegate._id)));
    } catch (err) {
      setDelegateError(err.response?.data?.message || err.message || "Unable to load delegate options");
    } finally {
      setDelegatesLoading(false);
    }
  };

  const saveDelegates = async () => {
    setDelegatesLoading(true);
    setDelegateError("");
    try {
      await API.put("/purchase-requests/delegates", { delegateIds: selectedDelegateIds });
      setDelegateModalOpen(false);
      await load();
    } catch (err) {
      setDelegateError(err.response?.data?.message || err.message || "Unable to save approval delegates");
    } finally {
      setDelegatesLoading(false);
    }
  };

  const createRequest = async (event) => {
    event.preventDefault();
    setFormError("");
    const quantity = Number(form.quantity);
    const expectedPurchasePrice = Number(form.expectedPurchasePrice);
    if (!form.targetWarehouse || !form.product) {
      setFormError("Select a warehouse and product.");
      return;
    }
    if (!Number.isInteger(quantity) || quantity < 1) {
      setFormError("Quantity must be a whole number greater than zero.");
      return;
    }
    if (!Number.isFinite(expectedPurchasePrice) || expectedPurchasePrice < 0) {
      setFormError("Enter a valid estimated unit cost.");
      return;
    }
    setSaving(true);
    try {
      await API.post("/purchase-requests", {
        targetWarehouse: form.targetWarehouse,
        notes: form.notes.trim(),
        items: [{
          product: form.product,
          quantity,
          expectedPurchasePrice,
          reason: form.reason.trim(),
        }],
      });
      setModalOpen(false);
      setForm({
        targetWarehouse: "",
        product: "",
        quantity: "1",
        expectedPurchasePrice: "",
        reason: "",
        notes: "",
      });
      await load();
    } catch (err) {
      setFormError(err.response?.data?.message || err.message || "Unable to create purchase request");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading purchase requests...</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Purchase Requests</h1>
            <p className="mt-1 text-sm text-slate-500">Review and approve purchase requests from employees.</p>
          </div>
          {canCreate && (
            <button type="button" onClick={() => setModalOpen(true)} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 flex items-center gap-2">
              <Plus className="h-4 w-4" /> New Request
            </button>
          )}
          {role === "business-owner" && (
            <button type="button" onClick={openDelegates} className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 flex items-center gap-2">
              <Users className="h-4 w-4" /> Approval Delegates
            </button>
          )}
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="grid gap-4 sm:grid-cols-2 mb-6">
          <select className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" value={filter.status} onChange={(e) => setFilter((prev) => ({ ...prev, status: e.target.value }))}>
            <option value="">All Status</option>
            <option value="draft">Draft</option>
            <option value="submitted">Submitted</option>
            <option value="approved">Approved</option>
            <option value="rejected">Rejected</option>
          </select>
          <input className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" placeholder="Search request number, product..." value={filter.search} onChange={(e) => setFilter((prev) => ({ ...prev, search: e.target.value }))} />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Request #</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Requested By</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Warehouse</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Items</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Est. Cost</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Status</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {requests.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-500">No purchase requests found.</td></tr>
              ) : (
                requests.map((r) => {
                  const itemCount = r.items?.length || 0;
                  const estCost = r.items?.reduce((sum, it) => sum + (it.expectedPurchasePrice || 0) * (it.quantity || 0), 0) || 0;
                  const canReview = r.status === "submitted";
                  const canSubmit = r.status === "draft";
                  return (
                    <tr key={r._id} className="group hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">{r.requestNumber}</td>
                      <td className="px-5 py-3 text-slate-600">{r.requestedByName || "—"}</td>
                      <td className="px-5 py-3 text-slate-600">{r.targetWarehouse?.name || r.targetWarehouse || "—"}</td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">{itemCount}</td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {money(estCost)}</td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_MAP[r.status] || "bg-slate-100 text-slate-600"}`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex gap-1">
                          <Link to={`/staff/purchase-requests/${r._id}`} className="text-xs text-emerald-600 hover:underline font-medium">View</Link>
                          {canSubmit && String(r.requestedBy?._id || r.requestedBy) === String(userInfo?._id || userInfo?.id) && canCreate && <button onClick={() => submit(r._id)} className="text-xs text-emerald-600 hover:underline font-medium">Submit</button>}
                          {canReview && r.canApprove && <button onClick={() => approve(r._id)} className="text-xs text-blue-600 hover:underline font-medium">Approve</button>}
                          {canReview && r.canApprove && <button onClick={() => reject(r._id)} className="text-xs text-rose-600 hover:underline font-medium">Reject</button>}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4 py-6">
            <form onSubmit={createRequest} className="max-h-full w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
              <h2 className="text-xl font-bold text-slate-900">New Purchase Request</h2>
              <p className="mt-1 text-sm text-slate-500">Create a draft, then submit it for approval.</p>
              {formError && <p role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{formError}</p>}
              <div className="mt-5 space-y-4">
                <label className="block text-sm font-medium text-slate-700">
                  Warehouse
                  <select required value={form.targetWarehouse} onChange={(event) => setForm((current) => ({ ...current, targetWarehouse: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3">
                    <option value="">Select assigned warehouse</option>
                    {warehouses.map((warehouse) => <option key={warehouse._id} value={warehouse._id}>{warehouse.name}</option>)}
                  </select>
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Product
                  <select required value={form.product} onChange={(event) => setForm((current) => ({ ...current, product: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 bg-white px-3">
                    <option value="">Select product</option>
                    {products.map((product) => <option key={product._id} value={product._id}>{product.name}{product.sku ? ` (${product.sku})` : ""}</option>)}
                  </select>
                </label>
                <div className="grid gap-4 sm:grid-cols-2">
                  <label className="block text-sm font-medium text-slate-700">
                    Quantity
                    <input type="number" min="1" step="1" required value={form.quantity} onChange={(event) => setForm((current) => ({ ...current, quantity: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3" />
                  </label>
                  <label className="block text-sm font-medium text-slate-700">
                    Estimated unit cost (Tk)
                    <input type="number" min="0" step="0.01" required value={form.expectedPurchasePrice} onChange={(event) => setForm((current) => ({ ...current, expectedPurchasePrice: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3" />
                  </label>
                </div>
                <label className="block text-sm font-medium text-slate-700">
                  Reason
                  <input value={form.reason} onChange={(event) => setForm((current) => ({ ...current, reason: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3" placeholder="Why is this item needed?" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Notes
                  <textarea rows="3" value={form.notes} onChange={(event) => setForm((current) => ({ ...current, notes: event.target.value }))} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
                </label>
              </div>
              <div className="mt-6 flex justify-end gap-3">
                <button type="button" onClick={() => setModalOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>
                <button type="submit" disabled={saving || !warehouses.length || !products.length} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{saving ? "Creating..." : "Create draft"}</button>
              </div>
            </form>
          </div>
        )}
        {delegateModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4 py-6">
            <div className="max-h-full w-full max-w-xl overflow-y-auto rounded-2xl bg-white p-6 shadow-xl">
              <h2 className="text-xl font-bold text-slate-900">Purchase Approval Delegates</h2>
              <p className="mt-1 text-sm text-slate-500">Choose active company employees who can approve purchase requests above the L1 limit. This does not grant them the Business Owner role.</p>
              {delegateError && <p role="alert" className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{delegateError}</p>}
              {delegatesLoading ? (
                <p className="py-8 text-center text-sm text-slate-500">Loading employees...</p>
              ) : (
                <div className="mt-5 max-h-80 space-y-2 overflow-y-auto">
                  {employees.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-500">No active eligible employees found.</p>
                  ) : employees.map((employee) => (
                    <label key={employee._id} className="flex items-center gap-3 rounded-lg border border-slate-200 px-3 py-2 text-sm text-slate-700">
                      <input
                        type="checkbox"
                        checked={selectedDelegateIds.includes(String(employee._id))}
                        onChange={(event) => setSelectedDelegateIds((current) =>
                          event.target.checked
                            ? [...current, String(employee._id)]
                            : current.filter((id) => id !== String(employee._id))
                        )}
                        className="rounded text-emerald-600 focus:ring-emerald-500"
                      />
                      <span>{employee.name} <span className="text-slate-400">({employee.email})</span></span>
                    </label>
                  ))}
                </div>
              )}
              <div className="mt-6 flex justify-end gap-3">
                <button type="button" onClick={() => setDelegateModalOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700">Cancel</button>
                <button type="button" onClick={saveDelegates} disabled={delegatesLoading} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50">{delegatesLoading ? "Saving..." : "Save delegates"}</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
