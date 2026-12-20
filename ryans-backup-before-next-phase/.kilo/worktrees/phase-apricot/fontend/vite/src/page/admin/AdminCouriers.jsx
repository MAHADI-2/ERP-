import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, RefreshCw, Search, Truck, ShieldAlert, Mail, Phone } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "./utils.js";

const TYPE_MAP = {
  manual: "bg-slate-100 text-slate-600",
  api: "bg-emerald-100 text-emerald-700",
};

const STATUS_MAP = {
  active: "bg-emerald-100 text-emerald-700",
  inactive: "bg-slate-100 text-slate-600",
};

export default function AdminCouriers() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [providers, setProviders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState({ type: "", status: "", search: "" });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter.type) params.set("type", filter.type);
      if (filter.status) params.set("isActive", filter.status === "active" ? "true" : "false");
      if (filter.search) params.set("search", filter.search);
      const { data } = await API.get(`/couriers?${params}`);
      setProviders(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load courier providers");
    } finally {
      setLoading(false);
    }
  }, [filter.type, filter.status, filter.search]);

  useEffect(() => {
    if (!userInfo) {
      navigate("/login");
      return;
    }
    load();
  }, [userInfo, navigate, load]);

  const toggleActive = async (id, currentlyActive) => {
    try {
      await API.put(`/couriers/${id}`, { isActive: !currentlyActive });
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to update courier status");
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading courier providers...</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Courier Providers</h1>
            <p className="mt-1 text-sm text-slate-500">Manage courier providers and delivery integrations.</p>
          </div>
          <Link to="#" className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 flex items-center gap-2">
            <Plus className="h-4 w-4" /> Add Provider
          </Link>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="grid gap-4 sm:grid-cols-3 mb-6">
          <select className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" value={filter.type} onChange={(e) => setFilter((prev) => ({ ...prev, type: e.target.value }))}>
            <option value="">All Types</option>
            <option value="manual">Manual</option>
            <option value="api">API Integration</option>
          </select>
          <select className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" value={filter.status} onChange={(e) => setFilter((prev) => ({ ...prev, status: e.target.value }))}>
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
          </select>
          <input className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" placeholder="Search name, contact..." value={filter.search} onChange={(e) => setFilter((prev) => ({ ...prev, search: e.target.value }))} />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Provider</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Type</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Config Status</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Contact</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">COD</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Tracking</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Status</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {providers.length === 0 ? (
                <tr><td colSpan={8} className="px-5 py-10 text-center text-slate-500">No courier providers found.</td></tr>
              ) : (
                providers.map((p) => {
                  const configured = p.isConfigured;
                  return (
                    <tr key={p._id} className="group hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <div className="font-semibold text-slate-900">{p.name || "—"}</div>
                        <div className="text-xs text-slate-500">{p.displayName || "—"}</div>
                      </td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${TYPE_MAP[p.type] || "bg-slate-100 text-slate-600"}`}>
                          {p.type}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${configured ? "bg-emerald-100 text-emerald-700" : "bg-amber-100 text-amber-700"}`}>
                          {configured ? "Configured" : "Not configured"}
                        </span>
                        {!configured && p.missingEnvVars && p.missingEnvVars.length > 0 && (
                          <div className="text-xs text-slate-500 mt-1">{p.missingEnvVars.join(", ")}</div>
                        )}
                      </td>
                      <td className="px-5 py-3 text-slate-600">
                        {p.contactPhone || "—"} <br />
                        {p.contactEmail || "—"}
                      </td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${p.supportsCOD ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                          {p.supportsCOD ? "Yes" : "No"}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${p.supportsTracking ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>
                          {p.supportsTracking ? "Yes" : "No"}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_MAP[p.isActive] || "bg-slate-100 text-slate-600"}`}>
                          {p.isActive ? "Active" : "Inactive"}
                        </span>
                      </td>
                      <td className="px-5 py-3">
                        <div className="flex gap-1">
                          <Link to={`/admin/couriers/${p._id}`} className="text-xs text-emerald-600 hover:underline font-medium">View</Link>
                          <button onClick={() => toggleActive(p._id, p.isActive)} className="text-xs font-medium hover:underline">
                            {p.isActive ? "Deactivate" : "Activate"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
          <h3 className="text-sm font-semibold text-amber-800 mb-2">About Courier Configuration</h3>
          <ul className="text-xs text-amber-700 space-y-1 list-disc list-inside">
            <li>API courier providers require environment variables (API keys, secrets) to be set on the server.</li>
            <li>Configuration status is computed at runtime from environment variables - secrets are never stored in the database.</li>
            <li>Manual couriers work without any API integration - suitable for in-house delivery or when no provider credentials are available.</li>
            <li>Never pretend a shipment was booked via API if no credentials are configured.</li>
          </ul>
        </div>
      </div>
    </div>
  );
}
