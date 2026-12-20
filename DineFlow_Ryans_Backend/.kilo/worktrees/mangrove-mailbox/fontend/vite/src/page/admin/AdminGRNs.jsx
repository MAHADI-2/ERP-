import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, RefreshCw, Barcode, X } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "./utils.js";

const STATUS_MAP = {
  draft: "bg-slate-100 text-slate-600",
  "pending-quality-inspection": "bg-amber-100 text-amber-700",
  completed: "bg-emerald-100 text-emerald-700",
  cancelled: "bg-rose-100 text-rose-700",
};

export default function AdminGRNs() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [grns, setGRNs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState({ status: "", search: "" });
  const [createOpen, setCreateOpen] = useState(false);
  const [poLoading, setPOLoading] = useState(false);
  const [purchaseOrders, setPurchaseOrders] = useState([]);
  const [selectedPOId, setSelectedPOId] = useState("");
  const [receiveItems, setReceiveItems] = useState([]);
  const [scanValue, setScanValue] = useState("");
  const [scanFeedback, setScanFeedback] = useState("");
  const [receiptNotes, setReceiptNotes] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter.status) params.set("status", filter.status);
      if (filter.search) params.set("search", filter.search);
      const { data } = await API.get(`/grns?${params}`);
      const payload = data?.data ?? data;
      setGRNs(Array.isArray(payload?.items) ? payload.items : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load GRNs");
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

  const cancel = async (id) => {
    const reason = prompt("Enter cancellation reason:");
    if (!reason) return;
    try {
      await API.post(`/grns/${id}/cancel`, { reason });
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to cancel GRN");
    }
  };

  const makeIdempotencyKey = () => globalThis.crypto?.randomUUID?.()
    || `grn-${Date.now()}-${Math.random().toString(36).slice(2)}`;

  const openCreate = async () => {
    setCreateOpen(true);
    setPOLoading(true);
    setError("");
    setScanFeedback("");
    setSelectedPOId("");
    setReceiveItems([]);
    setReceiptNotes("");
    setIdempotencyKey(makeIdempotencyKey());
    try {
      const { data } = await API.get("/grns/receivable-purchase-orders");
      setPurchaseOrders(Array.isArray(data.data?.items) ? data.data.items : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load receivable purchase orders");
    } finally {
      setPOLoading(false);
    }
  };

  const selectPurchaseOrder = (id) => {
    setSelectedPOId(id);
    const purchaseOrder = purchaseOrders.find((item) => String(item._id) === String(id));
    setReceiveItems((purchaseOrder?.items || []).map((item) => {
      const product = item.product && typeof item.product === "object" ? item.product : null;
      const variant = item.productVariant && typeof item.productVariant === "object" ? item.productVariant : null;
      const alreadyReceived = Number(item.receivedQuantity) || 0;
      return {
        product: String(product?._id || item.product),
        productVariant: item.productVariant ? String(variant?._id || item.productVariant) : "",
        name: item.name || variant?.name || product?.name || "Product",
        sku: item.sku || variant?.sku || product?.sku || "",
        orderedQuantity: Number(item.orderedQuantity) || 0,
        remainingQuantity: Math.max(0, (Number(item.orderedQuantity) || 0) - alreadyReceived),
        receivedQuantity: 0,
      };
    }).filter((item) => item.remainingQuantity > 0));
    setIdempotencyKey(makeIdempotencyKey());
    setScanFeedback("");
  };

  const scanReceivedItem = async (event) => {
    event.preventDefault();
    const scanned = scanValue.trim();
    if (!scanned) return;
    setScanValue("");
    setScanFeedback("");
    try {
      const { data } = await API.get(`/products/barcode-lookup?value=${encodeURIComponent(scanned)}`);
      const match = data.data;
      if (!match?.found) {
        setScanFeedback(`No product or variant matches "${scanned}".`);
        return;
      }
      const productId = String(match.product._id);
      const variantId = String(match.item._id || "");
      const sku = String(match.item.sku || "");
      const index = receiveItems.findIndex((item) =>
        item.product === productId &&
        (match.type === "variant"
          ? item.productVariant === variantId || item.sku === sku
          : !item.productVariant)
      );
      if (index < 0) {
        setScanFeedback(`${match.item.name || match.product.name} is not on the selected purchase order.`);
        return;
      }
      const item = receiveItems[index];
      if (item.receivedQuantity >= item.remainingQuantity) {
        setScanFeedback(`The remaining ordered quantity for ${item.name} has already been scanned.`);
        return;
      }
      setReceiveItems((current) => current.map((line, lineIndex) => lineIndex === index
        ? { ...line, receivedQuantity: line.receivedQuantity + 1 }
        : line));
      setIdempotencyKey(makeIdempotencyKey());
      setScanFeedback(`Scanned ${item.name}; received quantity increased by 1.`);
    } catch (err) {
      setScanFeedback(err.response?.data?.message || err.message || "Unable to look up this barcode.");
    }
  };

  const setReceivedQuantity = (index, value) => {
    const quantity = Number(value);
    setReceiveItems((current) => current.map((item, itemIndex) => itemIndex === index
      ? { ...item, receivedQuantity: Math.min(item.remainingQuantity, Math.max(0, Number.isSafeInteger(quantity) ? quantity : 0)) }
      : item));
    setIdempotencyKey(makeIdempotencyKey());
  };

  const submitGRN = async (event) => {
    event.preventDefault();
    const items = receiveItems.filter((item) => item.receivedQuantity > 0);
    if (!selectedPOId || !items.length) {
      setError("Select a receivable purchase order and scan or enter at least one received item.");
      return;
    }
    setSubmitting(true);
    setError("");
    try {
      await API.post("/grns", {
        purchaseOrder: selectedPOId,
        idempotencyKey,
        notes: receiptNotes,
        items: items.map(({ product, productVariant, sku, receivedQuantity }) => ({
          product,
          ...(productVariant ? { productVariant } : {}),
          sku,
          receivedQuantity,
        })),
      });
      setCreateOpen(false);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to create goods received note.");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading GRNs...</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Goods Receiving (GRN)</h1>
            <p className="mt-1 text-sm text-slate-500">Receive goods against approved purchase orders.</p>
          </div>
          <button type="button" onClick={openCreate} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 flex items-center gap-2">
            <Plus className="h-4 w-4" /> New GRN
          </button>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="grid gap-4 sm:grid-cols-2 mb-6">
          <select className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" value={filter.status} onChange={(e) => setFilter((prev) => ({ ...prev, status: e.target.value }))}>
            <option value="">All Status</option>
            <option value="draft">Draft</option>
            <option value="pending-quality-inspection">Pending Quality Inspection</option>
            <option value="completed">Completed</option>
            <option value="cancelled">Cancelled</option>
          </select>
          <input className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" placeholder="Search GRN number, PO number, supplier..." value={filter.search} onChange={(e) => setFilter((prev) => ({ ...prev, search: e.target.value }))} />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">GRN #</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">PO #</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Supplier</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Accepted Qty</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Amount</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Status</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {grns.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-500">No goods receiving notes found.</td></tr>
              ) : (
                grns.map((g) => {
                  return (
                    <tr key={g._id} className="group hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">{g.grnNumber}</td>
                      <td className="px-5 py-3 text-slate-600">{g.poNumber || "—"}</td>
                      <td className="px-5 py-3 text-slate-600">{g.supplierName || "—"}</td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">{g.totalAcceptedQuantity || 0}</td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {money(g.totalAmount || 0)}</td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_MAP[g.status] || "bg-slate-100 text-slate-600"}`}>
                          {g.status.replace(/-/g, " ")}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex gap-1">
                          <Link to={`/admin/grns/${g._id}`} className="text-xs text-emerald-600 hover:underline font-medium">View</Link>
                          {g.status === "draft" && <button onClick={() => cancel(g._id)} className="text-xs text-rose-600 hover:underline font-medium">Cancel</button>}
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
            <button type="button" className="fixed inset-0 bg-slate-950/50" aria-label="Close GRN form" onClick={() => setCreateOpen(false)} />
            <form onSubmit={submitGRN} className="relative max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
              <div className="mb-5 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Receive against purchase order</h2>
                  <p className="mt-1 text-sm text-slate-500">Scan each item once per unit; quantities cannot exceed the remaining PO quantity.</p>
                </div>
                <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">
                  <X className="h-5 w-5" />
                </button>
              </div>
              {error && <div role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
              <label className="mb-4 block text-sm font-medium text-slate-700">
                Purchase order
                <select
                  required
                  disabled={poLoading}
                  value={selectedPOId}
                  onChange={(event) => selectPurchaseOrder(event.target.value)}
                  className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5"
                >
                  <option value="">{poLoading ? "Loading orders..." : "Select an approved or partially received PO"}</option>
                  {purchaseOrders.map((purchaseOrder) => (
                    <option key={purchaseOrder._id} value={purchaseOrder._id}>
                      {purchaseOrder.poNumber} — {purchaseOrder.supplierName || "Supplier"} — {purchaseOrder.destinationWarehouse?.name || "Warehouse"}
                    </option>
                  ))}
                </select>
                {!poLoading && purchaseOrders.length === 0 && <span className="mt-1 block text-xs text-amber-700">No receivable purchase orders are assigned to your warehouse.</span>}
              </label>
              <div className="mb-4 flex flex-col gap-2 sm:flex-row">
                <input
                  autoFocus
                  aria-label="Scan received product barcode"
                  placeholder="Scan product/variant barcode or SKU and press Enter"
                  value={scanValue}
                  onChange={(event) => setScanValue(event.target.value)}
                  disabled={!selectedPOId}
                  className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2.5"
                />
                <button type="button" onClick={scanReceivedItem} disabled={!selectedPOId || !scanValue.trim()} className="inline-flex items-center justify-center gap-2 rounded-lg bg-slate-800 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
                  <Barcode className="h-4 w-4" /> Scan item
                </button>
              </div>
              {scanFeedback && <p role="status" className="mb-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">{scanFeedback}</p>}
              <div className="mb-4 max-h-64 overflow-auto rounded-xl border border-slate-200">
                {receiveItems.length === 0 ? (
                  <p className="p-6 text-center text-sm text-slate-500">Choose a purchase order with unreceived items.</p>
                ) : receiveItems.map((item, index) => (
                  <div key={`${item.product}-${item.productVariant || "base"}-${index}`} className="grid grid-cols-[1fr_100px] items-center gap-3 border-b border-slate-100 p-3 last:border-0">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{item.name}</p>
                      <p className="text-xs text-slate-500">{item.sku || "No SKU"} · {item.remainingQuantity} remaining</p>
                    </div>
                    <label className="text-xs text-slate-500">
                      Received
                      <input type="number" min="0" max={item.remainingQuantity} step="1" value={item.receivedQuantity} onChange={(event) => setReceivedQuantity(index, event.target.value)} className="mt-1 w-full rounded border border-slate-300 px-2 py-1.5 text-sm text-slate-900" />
                    </label>
                  </div>
                ))}
              </div>
              <label className="mb-5 block text-sm font-medium text-slate-700">
                Receiving notes (optional)
                <textarea value={receiptNotes} onChange={(event) => { setReceiptNotes(event.target.value); setIdempotencyKey(makeIdempotencyKey()); }} rows={2} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" />
              </label>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">Cancel</button>
                <button type="submit" disabled={submitting || !selectedPOId} className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {submitting ? "Saving..." : "Create GRN"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
