import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Percent, Plus, RefreshCw, Search, ShoppingBag, TrendingUp, Edit2 } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "./utils.js";

export default function AdminMarketing() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [campaigns, setCampaigns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await API.get("/campaigns");
      setCampaigns(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load campaigns");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const role = String(userInfo?.role || "").toLowerCase();
    if (!userInfo || role === "user" || role === "customer") {
      navigate(role === "user" || role === "customer" ? "/" : "/login");
      return;
    }
    load();
  }, [userInfo, navigate, load]);

  const toggle = async (id, current) => {
    try {
      await API.patch(`/campaigns/${id}/toggle-status`);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to update campaign");
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading campaigns...</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Marketing Campaigns</h1>
          </div>
          <Link to="#" className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 flex items-center gap-2">
            <Plus className="h-4 w-4" /> Create Campaign
          </Link>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Campaign</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Status</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Start</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">End</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Budget</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Revenue</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {campaigns.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-500">No campaigns found.</td></tr>
              ) : (
                campaigns.map((c) => (
                  <tr key={c._id} className="group hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-slate-900">{c.name || "—"}</td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${c.status === "active" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                        {c.status}
                      </span>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{c.startDate ? new Date(c.startDate).toLocaleDateString() : "—"}</td>
                    <td className="px-5 py-3 text-slate-600">{c.endDate ? new Date(c.endDate).toLocaleDateString() : "—"}</td>
                    <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {money(c.budget || 0)}</td>
                    <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {money(c.revenueGenerated || 0)}</td>
                    <td className="px-5 py-3">
                      <button onClick={() => toggle(c._id, c.status)} className="text-xs font-medium text-emerald-600 hover:underline">
                        {c.status === "active" ? "Pause" : "Activate"}
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
