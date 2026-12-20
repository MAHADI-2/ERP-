import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowLeft, RefreshCw, AlertTriangle, Inbox, Banknote, ShieldCheck } from "lucide-react";
import API from "../../services/api";
import { useWorkspace } from "../../context/WorkspaceContext";
import { money } from "./utils.js";
import { canManageCodSettlements } from "./codSettlementAccess.js";

/**
 * COD SETTLEMENTS (Stage B / B6)
 *
 * expected COD, courier-collected, courier fee, settlement received,
 * discrepancy, status pending/partial/settled/disputed.
 * Delivered never means money received: the cash record is created only when
 * a settlement is verified.
 */

const STATUS_STYLE = {
  pending: "bg-amber-100 text-amber-700",
  partial: "bg-blue-100 text-blue-700",
  settled: "bg-emerald-100 text-emerald-700",
  disputed: "bg-rose-100 text-rose-700",
};

export default function AdminCodSettlements() {
  const { permissions } = useWorkspace();
  const canSettle = canManageCodSettlements(permissions);
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get("tab") || "settlements";
  const status = searchParams.get("status") || "";

  const [data, setData] = useState({ items: [], summary: null });
  const [pending, setPending] = useState({ items: [] });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState("");
  const [form, setForm] = useState({});

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (tab === "pending") {
        const res = await API.get("/cod-settlements/pending");
        const payload = res.data?.data ?? res.data;
        setPending({
          ...(payload && typeof payload === "object" ? payload : {}),
          items: Array.isArray(payload?.items) ? payload.items : [],
        });
      } else {
        const params = new URLSearchParams();
        if (status) params.set("status", status);
        const res = await API.get(`/cod-settlements?${params}`);
        const payload = res.data?.data ?? res.data;
        setData({
          ...(payload && typeof payload === "object" ? payload : {}),
          items: Array.isArray(payload?.items) ? payload.items : [],
          summary: payload?.summary || null,
        });
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load COD settlements");
    } finally {
      setLoading(false);
    }
  }, [tab, status]);

  useEffect(() => {
    load();
  }, [load]);

  const setParam = (key, value) => {
    const next = new URLSearchParams(searchParams);
    if (value) next.set(key, value);
    else next.delete(key);
    setSearchParams(next);
  };

  const run = async (id, path, body) => {
    setBusy(id);
    setError("");
    setMessage("");
    try {
      const res = await API.post(`/cod-settlements/${id}/${path}`, body || {});
      setMessage(`Settlement ${res.data.data?.settlementNumber || ""} updated: ${res.data.data?.status || "ok"}`);
      setForm((prev) => ({ ...prev, [id]: {} }));
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Action failed");
    } finally {
      setBusy("");
    }
  };

  const createFor = async (order) => {
    setBusy(order.orderId);
    setError("");
    try {
      await API.post("/cod-settlements", { orderId: order.orderId, courierCollected: order.total });
      setMessage(`COD settlement created for ${order.orderNumber}`);
      setParam("tab", "settlements");
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Could not create settlement");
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
            <h1 className="text-2xl font-bold text-slate-900">COD Settlements</h1>
            <p className="mt-1 text-sm text-slate-500">
              Track expected COD, what the courier collected, its fee, the cash received and any discrepancy. Cash is recognised only when a settlement is verified.
            </p>
            {!canSettle && (
              <p className="mt-1 text-xs text-slate-500">View only. Settlement actions require the cod.settle permission.</p>
            )}
          </div>
          <button onClick={load} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <RefreshCw className={`h-4 w-4 inline ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>

        <div className="mb-4 flex flex-wrap items-center gap-2">
          <button
            onClick={() => setParam("tab", "settlements")}
            className={`rounded-xl px-3 py-1.5 text-sm font-medium ${tab === "settlements" ? "bg-emerald-600 text-white" : "bg-white border border-slate-300 text-slate-600"}`}
          >
            Settlements
          </button>
          <button
            onClick={() => setParam("tab", "pending")}
            className={`rounded-xl px-3 py-1.5 text-sm font-medium ${tab === "pending" ? "bg-emerald-600 text-white" : "bg-white border border-slate-300 text-slate-600"}`}
          >
            Delivered, unsettled
          </button>
          {tab === "settlements" && (
            <select value={status} onChange={(e) => setParam("status", e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm">
              <option value="">All statuses</option>
              {Object.keys(STATUS_STYLE).map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          )}
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <AlertTriangle className="h-4 w-4 inline mr-1" /> {error}
          </div>
        )}
        {message && (
          <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            <ShieldCheck className="h-4 w-4 inline mr-1" /> {message}
          </div>
        )}

        {tab === "settlements" && data.summary && (
          <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-5">
            {[
              ["Expected COD", data.summary.expected],
              ["Courier collected", data.summary.collected],
              ["Courier fees", data.summary.fees],
              ["Cash received", data.summary.settled],
              ["Records", data.summary.count],
            ].map(([label, value], i) => (
              <div key={label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
                <p className="mt-1 text-xl font-bold text-slate-900">{i === 4 ? value : `৳ ${money(value)}`}</p>
              </div>
            ))}
          </div>
        )}

        {loading && (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
            <p className="text-sm text-slate-600">Loading COD data...</p>
          </div>
        )}

        {!loading && tab === "pending" && (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            {pending.items.length === 0 ? (
              <div className="p-10 text-center">
                <Inbox className="mx-auto mb-3 h-10 w-10 text-slate-300" />
                <p className="text-sm text-slate-500">No delivered COD orders awaiting a settlement.</p>
              </div>
            ) : (
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="px-5 py-3 text-slate-500 font-semibold">Order</th>
                    <th className="px-5 py-3 text-slate-500 font-semibold">Customer</th>
                    <th className="px-5 py-3 text-right text-slate-500 font-semibold">Expected COD</th>
                    <th className="px-5 py-3 text-slate-500 font-semibold">Delivered</th>
                    {canSettle && <th className="px-5 py-3 text-slate-500 font-semibold">Action</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pending.items.map((o) => (
                    <tr key={o.orderId} className="hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">{o.orderNumber}</td>
                      <td className="px-5 py-3 text-slate-600">{o.customer || "—"}</td>
                      <td className="px-5 py-3 text-right font-medium">৳ {money(o.total)}</td>
                      <td className="px-5 py-3 text-slate-500">{o.deliveredAt ? new Date(o.deliveredAt).toLocaleDateString("en-BD") : "—"}</td>
                      {canSettle && <td className="px-5 py-3">
                        <button
                          disabled={busy === o.orderId}
                          onClick={() => createFor(o)}
                          className="text-xs font-semibold text-emerald-700 hover:underline disabled:opacity-40"
                        >
                          <Banknote className="h-3.5 w-3.5 inline mr-0.5" /> Create settlement
                        </button>
                      </td>}
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        )}

        {!loading && tab === "settlements" && (
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
            {data.items.length === 0 ? (
              <div className="p-10 text-center">
                <Inbox className="mx-auto mb-3 h-10 w-10 text-slate-300" />
                <p className="text-sm text-slate-500">No COD settlements recorded yet.</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50">
                      <th className="px-4 py-3 text-slate-500 font-semibold">Settlement</th>
                      <th className="px-4 py-3 text-slate-500 font-semibold">Order</th>
                      <th className="px-4 py-3 text-right text-slate-500 font-semibold">Expected</th>
                      <th className="px-4 py-3 text-right text-slate-500 font-semibold">Collected</th>
                      <th className="px-4 py-3 text-right text-slate-500 font-semibold">Fee</th>
                      <th className="px-4 py-3 text-right text-slate-500 font-semibold">Received</th>
                      <th className="px-4 py-3 text-right text-slate-500 font-semibold">Discrepancy</th>
                      <th className="px-4 py-3 text-slate-500 font-semibold">Status</th>
                      {canSettle && <th className="px-4 py-3 text-slate-500 font-semibold">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.items.map((s) => {
                      const f = form[s._id] || {};
                      return (
                        <tr key={s._id} className="align-top hover:bg-slate-50">
                          <td className="px-4 py-3 font-medium text-slate-900">{s.settlementNumber}</td>
                          <td className="px-4 py-3 text-slate-600">{s.orderNumber || s.order?.orderNumber}</td>
                          <td className="px-4 py-3 text-right">৳ {money(s.expectedCod)}</td>
                          <td className="px-4 py-3 text-right">৳ {money(s.courierCollected)}</td>
                          <td className="px-4 py-3 text-right">৳ {money(s.courierFee)}</td>
                          <td className="px-4 py-3 text-right font-medium">৳ {money(s.settledAmount)}</td>
                          <td className={`px-4 py-3 text-right font-bold ${s.discrepancy > 0 ? "text-rose-600" : s.discrepancy < 0 ? "text-amber-600" : "text-emerald-700"}`}>
                            ৳ {money(s.discrepancy)}
                          </td>
                          <td className="px-4 py-3">
                            <span className={`rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_STYLE[s.status] || "bg-slate-100"}`}>{s.status}</span>
                            {s.verifiedAt && <p className="mt-1 text-[11px] text-emerald-700">verified</p>}
                          </td>
                          {canSettle && <td className="px-4 py-3">
                            {["pending", "partial"].includes(s.status) && (
                              <div className="space-y-2 min-w-[190px]">
                                <input
                                  type="number"
                                  min="0"
                                  placeholder="Amount received"
                                  className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                  value={f.amount ?? ""}
                                  onChange={(e) => setForm((p) => ({ ...p, [s._id]: { ...p[s._id], amount: e.target.value } }))}
                                />
                                <input
                                  placeholder="Reference / bank slip"
                                  className="w-full rounded border border-slate-300 px-2 py-1 text-xs"
                                  value={f.reference ?? ""}
                                  onChange={(e) => setForm((p) => ({ ...p, [s._id]: { ...p[s._id], reference: e.target.value } }))}
                                />
                                <div className="flex gap-2">
                                  <button
                                    disabled={busy === s._id}
                                    onClick={() => run(s._id, "remittance", { settledAmount: Number(f.amount || 0), settlementReference: f.reference })}
                                    className="rounded bg-slate-800 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-40"
                                  >
                                    Record cash
                                  </button>
                                  <button
                                    disabled={busy === s._id}
                                    onClick={() => run(s._id, "dispute", { reason: f.reference || "Discrepancy reported" })}
                                    className="rounded border border-rose-300 px-2 py-1 text-[11px] font-semibold text-rose-700 disabled:opacity-40"
                                  >
                                    Dispute
                                  </button>
                                </div>
                              </div>
                            )}
                            {s.status === "settled" && !s.verifiedAt && (
                              <button
                                disabled={busy === s._id}
                                onClick={() => run(s._id, "verify", {})}
                                className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-40"
                              >
                                <ShieldCheck className="h-3 w-3 inline mr-0.5" /> Verify
                              </button>
                            )}
                            {s.status === "disputed" && (
                              <button
                                disabled={busy === s._id}
                                onClick={() => run(s._id, "verify", { force: true, discrepancyReason: f.reference })}
                                className="rounded bg-rose-600 px-2 py-1 text-[11px] font-semibold text-white disabled:opacity-40"
                              >
                                Force verify
                              </button>
                            )}
                          </td>}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
