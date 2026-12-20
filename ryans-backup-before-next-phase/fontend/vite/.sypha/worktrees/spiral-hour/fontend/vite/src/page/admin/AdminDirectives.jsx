import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Bell, Plus, RefreshCw, Search, Users, CheckCircle2 } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "./utils.js";

export default function AdminDirectives() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [directives, setDirectives] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await API.get("/directives");
      setDirectives(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load directives");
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

  const markRead = async (id) => {
    try {
      await API.patch(`/directives/${id}/read`);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to mark read");
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading directives...</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Internal Directives</h1>
          </div>
          <Link to="#" className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 flex items-center gap-2">
            <Plus className="h-4 w-4" /> Send Directive
          </Link>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Title</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Type</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Sender</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Date</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Status</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {directives.length === 0 ? (
                <tr><td colSpan={6} className="px-5 py-10 text-center text-slate-500">No directives found.</td></tr>
              ) : (
                directives.map((d) => (
                  <tr key={d._id} className="group hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-slate-900">{d.title || "—"}</td>
                    <td className="px-5 py-3 text-slate-600 capitalize">{d.type || "directive"}</td>
                    <td className="px-5 py-3 text-slate-600">{d.senderName || d.sender?.name || "—"}</td>
                    <td className="px-5 py-3 text-slate-600">{d.createdAt ? new Date(d.createdAt).toLocaleDateString() : "—"}</td>
                    <td className="px-5 py-3 text-right">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${d.status === "read" ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                        {d.status}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <button onClick={() => markRead(d._id)} className="text-xs font-medium text-emerald-600 hover:underline">
                        Mark as Read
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
