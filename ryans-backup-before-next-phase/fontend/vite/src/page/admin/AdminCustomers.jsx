import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, RefreshCw } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "./utils.js";

export default function AdminCustomers() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState({ search: "" });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter.search) params.set("search", filter.search);
      const { data } = await API.get(`/customers?${params}`);
      const payload = data?.data ?? data;
      setCustomers(
        Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.items)
            ? payload.items
            : Array.isArray(payload?.data)
              ? payload.data
              : []
      );
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load customers");
    } finally {
      setLoading(false);
    }
  }, [filter.search]);

  useEffect(() => {
    const role = String(userInfo?.role || "").toLowerCase();
    if (!userInfo || role === "user" || role === "customer") {
      navigate(role === "user" || role === "customer" ? "/" : "/login");
      return;
    }
    load();
  }, [userInfo, navigate, load]);

  const toggleBlock = async (id, currentlyBlocked) => {
    try {
      await API.patch(`/customers/${id}/toggle-block`);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to update customer status");
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading customers...</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Customer Management</h1>
          </div>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="mb-6">
          <input className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm w-full sm:w-96 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" placeholder="Search customers..." value={filter.search} onChange={(e) => setFilter((prev) => ({ ...prev, search: e.target.value }))} />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Name</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Email</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Phone</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Total Spent</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Orders</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Status</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {customers.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-500">No customers found.</td></tr>
              ) : (
                customers.map((c) => (
                  <tr key={c._id} className="group hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-slate-900">{c.name || "—"}</td>
                    <td className="px-5 py-3 text-slate-600">{c.email || "—"}</td>
                    <td className="px-5 py-3 text-slate-600">{c.phone || "—"}</td>
                    <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {money(c.totalSpending || 0)}</td>
                    <td className="px-5 py-3 text-slate-600">{c.orderCount || 0}</td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${c.isBlocked ? "bg-rose-100 text-rose-700" : "bg-emerald-100 text-emerald-700"}`}>
                        {c.isBlocked ? "Blocked" : "Active"}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <button onClick={() => toggleBlock(c._id, c.isBlocked)} className="text-xs font-medium text-emerald-600 hover:underline">
                        {c.isBlocked ? "Activate" : "Block"}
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
