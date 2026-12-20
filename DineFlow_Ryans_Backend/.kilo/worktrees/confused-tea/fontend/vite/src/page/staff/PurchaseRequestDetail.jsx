import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Check, LoaderCircle, RefreshCw, X } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useWorkspace } from "../../context/WorkspaceContext";

const money = (value) => `৳ ${Number(value || 0).toLocaleString("en-BD", { minimumFractionDigits: 2 })}`;
const displayName = (value) => {
  if (!value) return "—";
  if (typeof value === "string") return value;
  return value.name || value.companyName || value.email || value.requestNumber || "—";
};
const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString("en-BD", { dateStyle: "medium", timeStyle: "short" });
};

export default function PurchaseRequestDetail() {
  const { id } = useParams();
  const { userInfo } = useAuth();
  const { permissions } = useWorkspace();
  const [request, setRequest] = useState(null);
  const [loadedId, setLoadedId] = useState(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectionReason, setRejectionReason] = useState("");
  const mounted = useRef(true);

  const load = useCallback(async () => {
    try {
      const response = await API.get(`/purchase-requests/${encodeURIComponent(id || "")}`);
      const data = response.data?.data ?? response.data;
      if (!data || typeof data !== "object" || !data._id) {
        throw new Error("Purchase request details were not returned by the server.");
      }
      if (mounted.current) {
        setRequest(data);
        setError("");
        setLoadedId(id);
      }
    } catch (err) {
      if (mounted.current) {
        setRequest(null);
        setError(err.response?.data?.message || err.message || "Unable to load purchase request.");
        setLoadedId(id);
      }
    }
  }, [id]);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => { mounted.current = false; };
  }, [load]);

  const submit = async () => {
    if (!request) return;
    setSaving(true);
    setError("");
    try {
      await API.post(`/purchase-requests/${request._id}/submit`);
      setLoadedId(null);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to submit purchase request.");
    } finally {
      setSaving(false);
    }
  };

  const approve = async () => {
    if (!request) return;
    setSaving(true);
    setError("");
    try {
      await API.post(`/purchase-requests/${request._id}/approve`);
      setLoadedId(null);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to approve purchase request.");
    } finally {
      setSaving(false);
    }
  };

  const reject = async (event) => {
    event.preventDefault();
    const reason = rejectionReason.trim();
    if (!reason) {
      setError("A rejection reason is required.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await API.post(`/purchase-requests/${request._id}/reject`, { reason });
      setRejectOpen(false);
      setRejectionReason("");
      setLoadedId(null);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to reject purchase request.");
    } finally {
      setSaving(false);
    }
  };

  if (loadedId !== id) {
    return <div className="mx-auto max-w-4xl px-4 py-20 text-center text-slate-600"><LoaderCircle className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />Loading purchase request…</div>;
  }

  if (error && !request) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16">
        <div role="alert" className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
          <h1 className="text-lg font-bold text-slate-900">Unable to load purchase request</h1>
          <p className="mt-2 text-sm text-rose-700">{error}</p>
          <div className="mt-5 flex justify-center gap-3">
            <Link to="/staff/purchase-requests" className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-medium text-white">Back to requests</Link>
            <button type="button" onClick={() => { setError(""); setLoadedId(null); load(); }} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium"><RefreshCw className="h-4 w-4" /> Retry</button>
          </div>
        </div>
      </div>
    );
  }
  if (!request) return null;

  const requestItems = Array.isArray(request.items) ? request.items : [];
  const requestedById = request.requestedBy?._id || request.requestedBy;
  const currentUserId = userInfo?._id || userInfo?.id;
  const canSubmit = request.status === "draft" &&
    String(requestedById) === String(currentUserId) &&
    permissions.includes("purchase.create");
  const canReview = request.status === "submitted" && request.canApprove === true;
  const estimatedTotal = requestItems.reduce(
    (sum, item) => sum + Number(item.quantity || 0) * Number(item.expectedPurchasePrice || 0),
    0
  );

  return (
    <div className="mx-auto w-full max-w-5xl px-3 py-5 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link to="/staff/purchase-requests" className="inline-flex items-center gap-2 text-sm font-medium text-emerald-700 hover:text-emerald-800">
          <ArrowLeft className="h-4 w-4" /> Back to Purchase Requests
        </Link>
        <div className="flex flex-wrap gap-2">
          {canSubmit && <button type="button" disabled={saving} onClick={submit} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">Submit for approval</button>}
          {canReview && (
            <>
              <button type="button" disabled={saving} onClick={approve} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"><Check className="h-4 w-4" /> Approve</button>
              <button type="button" disabled={saving} onClick={() => { setError(""); setRejectOpen(true); }} className="inline-flex items-center gap-2 rounded-lg border border-rose-300 px-4 py-2 text-sm font-semibold text-rose-700 disabled:opacity-60"><X className="h-4 w-4" /> Reject</button>
            </>
          )}
        </div>
      </div>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <header className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 px-5 py-5 sm:px-7">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Purchase Request</p>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">{request.requestNumber || "Request details"}</h1>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold capitalize text-slate-700">{request.status}</span>
        </header>

        {error && <div role="alert" className="mx-5 mt-5 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 sm:mx-7">{error}</div>}

        <div className="grid gap-4 border-b border-slate-100 p-5 sm:grid-cols-2 sm:p-7">
          <Info label="Requested by" value={displayName(request.requestedBy)} />
          <Info label="Target warehouse" value={displayName(request.targetWarehouse)} />
          <Info label="Preferred supplier" value={displayName(request.preferredSupplier)} />
          <Info label="Submitted" value={formatDate(request.submittedAt)} />
          <Info label="Approved by" value={displayName(request.approvedBy)} />
          <Info label="Approved at" value={formatDate(request.approvedAt)} />
        </div>

        <div className="p-5 sm:p-7">
          <h2 className="text-base font-bold text-slate-900">Requested items</h2>
          <div className="mt-3 overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="px-4 py-3">Product</th><th className="px-4 py-3">SKU</th><th className="px-4 py-3 text-right">Quantity</th><th className="px-4 py-3 text-right">Expected unit cost</th><th className="px-4 py-3 text-right">Line total</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {requestItems.map((item, index) => {
                  const quantity = Number(item.quantity || 0);
                  const unitCost = Number(item.expectedPurchasePrice || 0);
                  return (
                    <tr key={`${item.product?._id || item.product || "item"}-${index}`}>
                      <td className="px-4 py-3 font-medium text-slate-800">{item.name || displayName(item.product)}</td>
                      <td className="px-4 py-3 text-slate-600">{item.sku || item.product?.sku || "—"}</td>
                      <td className="px-4 py-3 text-right">{quantity.toLocaleString("en-BD")}</td>
                      <td className="px-4 py-3 text-right">{money(unitCost)}</td>
                      <td className="px-4 py-3 text-right font-semibold">{money(quantity * unitCost)}</td>
                    </tr>
                  );
                })}
              </tbody>
              <tfoot className="border-t border-slate-200 bg-slate-50">
                <tr><td colSpan={4} className="px-4 py-3 text-right font-bold text-slate-700">Estimated total</td><td className="px-4 py-3 text-right font-bold text-slate-900">{money(estimatedTotal)}</td></tr>
              </tfoot>
            </table>
          </div>
          {requestItems.some((item) => item.reason) && (
            <div className="mt-5">
              <h3 className="text-sm font-bold text-slate-800">Item reasons</h3>
              <ul className="mt-2 space-y-1 text-sm text-slate-600">
                {requestItems.map((item, index) => item.reason ? <li key={`${index}-${item.reason}`}>{item.name || displayName(item.product)}: {item.reason}</li> : null)}
              </ul>
            </div>
          )}
          {request.notes && <div className="mt-5"><h3 className="text-sm font-bold text-slate-800">Notes</h3><p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">{request.notes}</p></div>}
          {request.status === "rejected" && request.rejectionReason && <div className="mt-5 rounded-lg border border-rose-200 bg-rose-50 p-4"><h3 className="text-sm font-bold text-rose-800">Rejection reason</h3><p className="mt-1 text-sm text-rose-700">{request.rejectionReason}</p></div>}
          {request.status === "submitted" && !canReview && <p className="mt-5 text-sm text-slate-500">This request is awaiting an authorized approver. You cannot approve your own request.</p>}
        </div>
      </section>

      {rejectOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 px-4 py-6">
          <form onSubmit={reject} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">Reject {request.requestNumber}</h2>
            <p className="mt-1 text-sm text-slate-500">A reason is required and will be saved with the request.</p>
            <label className="mt-4 block text-sm font-medium text-slate-700">
              Rejection reason
              <textarea required minLength={2} maxLength={1000} value={rejectionReason} onChange={(event) => setRejectionReason(event.target.value)} className="mt-1 min-h-28 w-full rounded-lg border border-slate-300 p-3 outline-none focus:border-emerald-500" />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" disabled={saving} onClick={() => setRejectOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">Cancel</button>
              <button type="submit" disabled={saving || !rejectionReason.trim()} className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60">{saving ? "Saving…" : "Reject request"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

function Info({ label, value }) {
  return <div><p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p><p className="mt-1 text-sm font-medium text-slate-800">{value || "—"}</p></div>;
}
