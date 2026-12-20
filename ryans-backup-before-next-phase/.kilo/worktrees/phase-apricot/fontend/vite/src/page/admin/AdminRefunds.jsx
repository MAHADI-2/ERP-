import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, RefreshCw, AlertTriangle, Inbox, CheckCircle2, XCircle } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "./utils.js";

/**
 * REFUNDS (Stage B / B4)
 * requested -> approved -> processing -> completed | rejected | failed
 * The financial record is created by the backend only on completion.
 */

const STATUS_STYLE = {
  requested: "bg-slate-100 text-slate-700",
  approved: "bg-blue-100 text-blue-700",
  processing: "bg-amber-100 text-amber-700",
  completed: "bg-emerald-100 text-emerald-700",
  rejected: "bg-rose-100 text-rose-700",
  failed: "bg-rose-100 text-rose-700",
};

const NEXT_ACTION = {
  requested: [
    { label: "Approve", action: "approve", style: "text-emerald-700" },
    { label: "Reject", action: "reject", style: "text-rose-700" },
  ],
  approved: [{ label: "Start processing", action: "process", style: "text-amber-700" }],
  processing: [
    { label: "Mark completed", action: "complete", style: "text-emerald-700" },
    { label: "Mark failed", action: "fail", style: "text-rose-700" },
  ],
};

export default function AdminRefunds() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [status, setStatus] = useState("");
  const [reference, setReference] = useState("");
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (status) params.set("status", status);
      const { data } = await API.get(`/refunds?${params}`);
      setItems(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load refunds");
    } finally {
      setLoading(false);
    }
  }, [status]);

  useEffect(() => {
    if (!userInfo || !["admin", "manager", "sr"].includes(userInfo.role)) {
      navigate("/login");
      return;
    }
    load();
  }, [userInfo, navigate, load]);

  const act = async (refund, action) => {
    setBusy(refund._id);
    setError("");
    try {
      const body = {};
      if (action === "reject" || action === "fail") body.reason = reason || "Rejected by admin";
      if (action === "process" || action === "complete") {
        if (reference) body.referenceNumber = reference;
      }
      await API.post(`/refunds/${refund._id}/${action}`, body);
      setReference("");
      setReason("");
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Action failed");
    } finally {
      setBusy("");
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600 inline-flex items-center">
          <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
        </Link>
        <div className="mt-2 mb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Refunds</h1>
            <p className="mt-1 text-sm text-slate-500">
              requested → approved → processing → completed / rejected / failed. A ledger entry is created only when a refund is completed.
            </p>
          </div>
          <div className="flex gap-2">
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="">All statuses</option>
              {Object.keys(STATUS_STYLE).map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
            <button onClick={load} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
              <RefreshCw className={`h-4 w-4 inline ${loading ? "animate-spin" : ""}`} /> Refresh
            </button>
          </div>
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <AlertTriangle className="h-4 w-4 inline mr-1" /> {error}
          </div>
        )}

        <div className="mb-4 grid gap-3 sm:grid-cols-2">
          <input
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            placeholder="Reference / transaction id (optional)"
            value={reference}
            onChange={(e) => setReference(e.target.value)}
          />
          <input
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
            placeholder="Reason (used for reject / fail)"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </div>

        {loading && (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
            <p className="text-sm text-slate-600">Loading refunds...</p>
          </div>
        )}

        {!loading && !error && items.length === 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <Inbox className="mx-auto mb-3 h-10 w-10 text-slate-300" />
            <h3 className="text-lg font-bold text-slate-900 mb-1">No refunds</h3>
            <p className="text-sm text-slate-500">Refund requests appear here after a paid order is cancelled or a return is resolved as refund.</p>
          </div>
        )}

        {!loading && items.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="px-5 py-3 text-slate-500 font-semibold">Order</th>
                    <th className="px-5 py-3 text-slate-500 font-semibold">Customer</th>
                    <th className="px-5 py-3 text-right text-slate-500 font-semibold">Amount</th>
                    <th className="px-5 py-3 text-slate-500 font-semibold">Status</th>
                    <th className="px-5 py-3 text-slate-500 font-semibold">Reason</th>
                    <th className="px-5 py-3 text-slate-500 font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((r) => (
                    <tr key={r._id} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">{r.orderNumber || r.order?.orderNumber || "—"}</td>
                      <td className="px-5 py-3 text-slate-600">{r.customer?.name || r.customerName || "—"}</td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {money(r.amount)}</td>
                      <td className="px-5 py-3">
                        <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_STYLE[r.status] || "bg-slate-100 text-slate-600"}`}>
                          {r.status}
                        </span>
                      </td>
                      <td className="px-5 py-3 text-slate-600 max-w-xs truncate" title={r.reason}>{r.reason || "—"}</td>
                      <td className="px-5 py-3">
                        <div className="flex flex-wrap gap-2">
                          {(NEXT_ACTION[r.status] || []).map((a) => (
                            <button
                              key={a.action}
                              disabled={busy === r._id}
                              onClick={() => act(r, a.action)}
                              className={`text-xs font-semibold hover:underline disabled:opacity-40 ${a.style}`}
                            >
                              {a.action === "approve" && <CheckCircle2 className="h-3.5 w-3.5 inline mr-0.5" />}
                              {a.action === "reject" || a.action === "fail" ? <XCircle className="h-3.5 w-3.5 inline mr-0.5" /> : null}
                              {a.label}
                            </button>
                          ))}
                          {["completed", "rejected", "failed"].includes(r.status) && (
                            <span className="text-xs text-slate-400">No further action</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
