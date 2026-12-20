import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, RefreshCw, Search, ShoppingBag, ShieldAlert, Clock, Truck } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "./utils.js";

const STATUS_MAP = {
  draft: "bg-slate-100 text-slate-600",
  submitted: "bg-blue-100 text-blue-700",
  approved: "bg-emerald-100 text-emerald-700",
  rejected: "bg-rose-100 text-rose-700",
};

export default function AdminPurchaseRequests() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [requests, setRequests] = useState([]);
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
      const { data } = await API.get(`/purchase-requests?${params}`);
      setRequests(Array.isArray(data.items) ? data.items : []);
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
          <Link to="#" className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 flex items-center gap-2">
            <Plus className="h-4 w-4" /> New Request
          </Link>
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
                  const canApprove = r.status === "submitted";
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
                          <Link to={`/admin/purchase-requests/${r._id}`} className="text-xs text-emerald-600 hover:underline font-medium">View</Link>
                          {canSubmit && <button onClick={() => submit(r._id)} className="text-xs text-emerald-600 hover:underline font-medium">Submit</button>}
                          {canApprove && <button onClick={() => approve(r._id)} className="text-xs text-blue-600 hover:underline font-medium">Approve</button>}
                          {canApprove && <button onClick={() => reject(r._id)} className="text-xs text-rose-600 hover:underline font-medium">Reject</button>}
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
