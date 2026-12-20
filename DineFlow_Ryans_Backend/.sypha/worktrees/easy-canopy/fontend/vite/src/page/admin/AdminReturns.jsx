import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, RefreshCw, Search, Truck, ShieldAlert, Package, Phone, Clock, AlertTriangle, Edit2, Mail, CheckCircle2, XCircle, RotateCcw } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "./utils.js";

const STATUS_MAP = {
  requested: "bg-slate-100 text-slate-600",
  "under-review": "bg-blue-100 text-blue-700",
  approved: "bg-indigo-100 text-indigo-700",
  rejected: "bg-rose-100 text-rose-700",
  "pickup-scheduled": "bg-purple-100 text-purple-700",
  received: "bg-amber-100 text-amber-700",
  "quality-inspection": "bg-orange-100 text-orange-700",
  resolved: "bg-emerald-100 text-emerald-700",
  closed: "bg-slate-100 text-slate-600",
};

const RESOLUTION_MAP = {
  refund: "bg-rose-100 text-rose-700",
  replacement: "bg-emerald-100 text-emerald-700",
  "exchange": "bg-blue-100 text-blue-700",
  "store-credit": "bg-indigo-100 text-indigo-700",
};

const STATUS_TRANSITIONS = {
  requested: ["under-review", "rejected"],
  "under-review": ["approved", "rejected"],
  approved: ["pickup-scheduled", "rejected"],
  "pickup-scheduled": ["received", "rejected"],
  received: ["quality-inspection"],
  "quality-inspection": ["resolved"],
  resolved: ["closed"],
};

export default function AdminReturns() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [returns, setReturns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState({ status: "", search: "" });
  const [activeReturn, setActiveReturn] = useState(null);
  const [activeTab, setActiveTab] = useState("list");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter.status) params.set("status", filter.status);
      if (filter.search) params.set("search", filter.search);
      const { data } = await API.get(`/returns?${params}`);
      setReturns(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load returns");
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

  const canTransition = (from, to) => {
    const valid = STATUS_TRANSITIONS[from];
    return valid && valid.includes(to);
  };

  const updateStatus = async (id, status) => {
    try {
      await API.patch(`/returns/${id}/status`, { status, note: `Updated to ${status}` });
      await load();
      setActiveReturn(null);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to update return status");
    }
  };

  const processInspection = async (id, items, notes) => {
    try {
      await API.post(`/returns/${id}/quality-inspection`, { inspectedBy: userInfo._id, items, notes });
      await load();
      setActiveReturn(null);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to record quality inspection");
    }
  };

  const processResolution = async (id, resolution, refundAmount, note) => {
    try {
      await API.post(`/returns/${id}/resolution`, { resolution, refundAmount, note });
      await load();
      setActiveReturn(null);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to process resolution");
    }
  };

  const closeReturn = async (id, note) => {
    try {
      await API.post(`/returns/${id}/close`, { note });
      await load();
      setActiveReturn(null);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to close return");
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading returns...</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Returns Management</h1>
            <p className="mt-1 text-sm text-slate-500">Process returns, quality inspections, and resolutions.</p>
          </div>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        {/* List View */}
        {activeTab === "list" && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 mb-6">
              <select className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" value={filter.status} onChange={(e) => setFilter((prev) => ({ ...prev, status: e.target.value }))}>
                <option value="">All Status</option>
                <option value="requested">Requested</option>
                <option value="under-review">Under Review</option>
                <option value="approved">Approved</option>
                <option value="rejected">Rejected</option>
                <option value="pickup-scheduled">Pickup Scheduled</option>
                <option value="received">Received</option>
                <option value="quality-inspection">Quality Inspection</option>
                <option value="resolved">Resolved</option>
                <option value="closed">Closed</option>
              </select>
              <input className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" placeholder="Search return #, order #, customer..." value={filter.search} onChange={(e) => setFilter((prev) => ({ ...prev, search: e.target.value }))} />
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
              <table className="w-full text-left text-sm">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50">
                    <th className="px-5 py-3 text-slate-500 font-semibold">Return #</th>
                    <th className="px-5 py-3 text-slate-500 font-semibold">Order #</th>
                    <th className="px-5 py-3 text-slate-500 font-semibold">Customer</th>
                    <th className="px-5 py-3 text-slate-500 font-semibold text-right">Refund Amount</th>
                    <th className="px-5 py-3 text-slate-500 font-semibold">Status</th>
                    <th className="px-5 py-3 text-slate-500 font-semibold">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {returns.length === 0 ? (
                    <tr><td colSpan={6} className="px-5 py-10 text-center text-slate-500">No returns found.</td></tr>
                  ) : (
                    returns.map((r) => {
                      const nextStatuses = STATUS_TRANSITIONS[r.status] || [];
                      return (
                        <tr key={r._id} className="group hover:bg-slate-50">
                          <td className="px-5 py-3 font-medium text-slate-900">RET-{r._id.slice(-6)}</td>
                          <td className="px-5 py-3 text-slate-600">{r.order?.orderNumber || "—"}</td>
                          <td className="px-5 py-3 text-slate-600">{r.customer?.name || "—"}</td>
                          <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {money(r.refundAmount || 0)}</td>
                          <td className="px-5 py-3">
                            <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_MAP[r.status] || "bg-slate-100 text-slate-600"}`}>
                              {r.status.replace(/-/g, " ")}
                            </span>
                          </td>
                          <td className="px-5 py-3">
                            <div className="flex gap-1">
                              <button onClick={() => { setActiveReturn(r); setActiveTab("detail"); }} className="text-xs text-emerald-600 hover:underline font-medium">View</button>
                              {nextStatuses.includes("rejected") && (
                                <button onClick={() => updateStatus(r._id, "rejected")} className="text-xs text-rose-600 hover:underline font-medium">Reject</button>
                              )}
                              {nextStatuses.includes("under-review") && (
                                <button onClick={() => updateStatus(r._id, "under-review")} className="text-xs text-blue-600 hover:underline font-medium">Review</button>
                              )}
                              {nextStatuses.includes("approved") && (
                                <button onClick={() => updateStatus(r._id, "approved")} className="text-xs text-indigo-600 hover:underline font-medium">Approve</button>
                              )}
                              {nextStatuses.includes("pickup-scheduled") && (
                                <button onClick={() => updateStatus(r._id, "pickup-scheduled")} className="text-xs text-purple-600 hover:underline font-medium">Schedule Pickup</button>
                              )}
                              {nextStatuses.includes("received") && (
                                <button onClick={() => updateStatus(r._id, "received")} className="text-xs text-amber-600 hover:underline font-medium">Mark Received</button>
                              )}
                              {nextStatuses.includes("quality-inspection") && (
                                <button onClick={() => { setActiveReturn(r); setActiveTab("inspection"); }} className="text-xs text-orange-600 hover:underline font-medium">Inspect</button>
                              )}
                              {nextStatuses.includes("resolved") && (
                                <button onClick={() => { setActiveReturn(r); setActiveTab("resolution"); }} className="text-xs text-emerald-600 hover:underline font-medium">Resolve</button>
                              )}
                              {nextStatuses.includes("closed") && (
                                <button onClick={() => { setActiveReturn(r); setActiveTab("close"); }} className="text-xs text-slate-600 hover:underline font-medium">Close</button>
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
          </>
        )}

        {/* Detail / Action Views */}
        {activeReturn && activeTab !== "list" && (
          <div className="mb-6 flex items-center gap-2">
            <button onClick={() => { setActiveTab("list"); setActiveReturn(null); }} className="text-sm text-slate-600 hover:text-emerald-600 flex items-center gap-1">
              <ArrowLeft className="h-4 w-4" /> Back to List
            </button>
          </div>
        )}

        {/* Inspection View */}
        {activeReturn && activeTab === "inspection" && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm max-w-2xl">
            <h2 className="text-lg font-bold text-slate-900 mb-4">Quality Inspection: RET-{activeReturn._id.slice(-6)}</h2>
            <p className="text-sm text-slate-600 mb-6">
              Order: <span className="font-medium">{activeReturn.order?.orderNumber}</span> · Customer: <span className="font-medium">{activeReturn.customer?.name}</span>
            </p>
            <div className="space-y-4">
              {activeReturn.items.map((item, idx) => (
                <div key={idx} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex items-start justify-between mb-3">
                    <div className="flex-1">
                      <h3 className="font-semibold text-slate-900">{item.name}</h3>
                      <p className="text-sm text-slate-600">Qty returned: {item.quantity}</p>
                    </div>
                    <span className="text-sm font-medium text-slate-900">৳ {money(item.unitPrice * item.quantity)}</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Sellable Qty</label>
                      <input type="number" min="0" max={item.quantity} defaultValue={item.sellableQuantity} className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-emerald-500 outline-none" onChange={(e) => {
                        const val = Number(e.target.value);
                        const damaged = Number(document.getElementById(`damaged-${idx}`)?.value || 0);
                        const rejected = Number(document.getElementById(`rejected-${idx}`)?.value || 0);
                        // Just store in state would be better but this works for demo
                      }} />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Damaged Qty</label>
                      <input id={`damaged-${idx}`} type="number" min="0" max={item.quantity} defaultValue={item.damagedQuantity} className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-emerald-500 outline-none" />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-500 mb-1">Rejected Qty</label>
                      <input id={`rejected-${idx}`} type="number" min="0" max={item.quantity} defaultValue={item.rejectedQuantity} className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-emerald-500 outline-none" />
                    </div>
                  </div>
                  <div className="mt-3">
                    <label className="block text-xs font-semibold text-slate-500 mb-1">Inspection Notes</label>
                    <textarea defaultValue={item.inspectionNotes} rows="2" className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-emerald-500 outline-none" />
                  </div>
                </div>
              ))}
              <div className="mt-6">
                <label className="block text-xs font-semibold text-slate-500 mb-1">Overall Inspection Notes</label>
                <textarea id="overall-notes" rows="3" className="w-full rounded border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-emerald-500 outline-none" placeholder="Overall quality inspection notes..." />
              </div>
              <div className="mt-6 flex gap-3">
                <button onClick={() => { setActiveTab("list"); setActiveReturn(null); }} className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition">Cancel</button>
                <button onClick={() => {
                  const items = activeReturn.items.map((item, idx) => ({
                    itemId: String(item._id),
                    sellableQuantity: Number(document.querySelector(`input:nth-of-type(1)`)?.value || 0),
                    damagedQuantity: Number(document.getElementById(`damaged-${idx}`)?.value || 0),
                    rejectedQuantity: Number(document.getElementById(`rejected-${idx}`)?.value || 0),
                    notes: "",
                  }));
                  processInspection(activeReturn._id, items, document.getElementById("overall-notes")?.value || "");
                }} className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition">Record Inspection</button>
              </div>
            </div>
          </div>
        )}

        {/* Resolution View */}
        {activeReturn && activeTab === "resolution" && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm max-w-xl">
            <h2 className="text-lg font-bold text-slate-900 mb-4">Resolution: RET-{activeReturn._id.slice(-6)}</h2>
            <p className="text-sm text-slate-600 mb-6">
              Sellable: {activeReturn.totalSellableQuantity} · Damaged: {activeReturn.totalDamagedQuantity} · Rejected: {activeReturn.totalRejectedQuantity}
            </p>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Resolution Type</label>
                <select id="resolution-type" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500">
                  <option value="refund">Refund</option>
                  <option value="replacement">Replacement</option>
                  <option value="exchange">Exchange</option>
                  <option value="store-credit">Store Credit</option>
                </select>
              </div>
              <div id="refund-amount-field">
                <label className="block text-xs font-semibold text-slate-500 mb-1">Refund Amount (৳)</label>
                <input type="number" id="refund-amount" defaultValue={activeReturn.refundAmount || 0} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Notes</label>
                <textarea id="resolution-notes" rows="2" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" placeholder="Resolution notes..." />
              </div>
              <div className="mt-6 flex gap-3">
                <button onClick={() => { setActiveTab("list"); setActiveReturn(null); }} className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition">Cancel</button>
                <button onClick={() => {
                  const resolution = document.getElementById("resolution-type")?.value;
                  const refundAmount = Number(document.getElementById("refund-amount")?.value || 0);
                  processResolution(activeReturn._id, resolution, refundAmount, document.getElementById("resolution-notes")?.value || "");
                }} className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition">Process Resolution</button>
              </div>
            </div>
          </div>
        )}

        {/* Close View */}
        {activeReturn && activeTab === "close" && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm max-w-xl">
            <h2 className="text-lg font-bold text-slate-900 mb-4">Close Return: RET-{activeReturn._id.slice(-6)}</h2>
            <p className="text-sm text-slate-600 mb-6">
              Resolution: <span className={`font-medium ${RESOLUTION_MAP[activeReturn.resolution] || "text-slate-600"}`}>{activeReturn.resolution?.replace(/-/g, " ") || "None"}</span> · Refund: ৳ {money(activeReturn.refundAmount || 0)}
            </p>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-500 mb-1">Closing Notes</label>
                <textarea id="close-notes" rows="2" className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" placeholder="Notes for closing this return..." />
              </div>
              <div className="mt-6 flex gap-3">
                <button onClick={() => { setActiveTab("list"); setActiveReturn(null); }} className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition">Cancel</button>
                <button onClick={() => closeReturn(activeReturn._id, document.getElementById("close-notes")?.value || "")} className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition">Close Return</button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
