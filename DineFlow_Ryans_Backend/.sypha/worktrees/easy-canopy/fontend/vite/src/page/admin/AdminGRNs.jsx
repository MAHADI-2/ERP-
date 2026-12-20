import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, RefreshCw, Search, Truck, ShieldAlert, Package, ClipboardCheck, AlertTriangle } from "lucide-react";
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

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter.status) params.set("status", filter.status);
      if (filter.search) params.set("search", filter.search);
      const { data } = await API.get(`/grns?${params}`);
      setGRNs(Array.isArray(data.items) ? data.items : []);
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
          <Link to="#" className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 flex items-center gap-2">
            <Plus className="h-4 w-4" /> New GRN
          </Link>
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
      </div>
    </div>
  );
}
