import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, RefreshCw, Search, Truck, Users, ShieldAlert, Edit2, Phone, Mail, MapPin } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "./utils.js";

const STATUS_MAP = {
  active: "bg-emerald-100 text-emerald-700",
  inactive: "bg-slate-100 text-slate-600",
  suspended: "bg-amber-100 text-amber-700",
  blacklisted: "bg-rose-100 text-rose-700",
};

export default function AdminSuppliers() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [suppliers, setSuppliers] = useState([]);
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
      const { data } = await API.get(`/suppliers?${params}`);
      setSuppliers(Array.isArray(data.items) ? data.items : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load suppliers");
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

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading suppliers...</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Supplier Management</h1>
            <p className="mt-1 text-sm text-slate-500">Manage suppliers, track purchase history and outstanding balances.</p>
          </div>
          <Link to="#" className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 flex items-center gap-2">
            <Plus className="h-4 w-4" /> Add Supplier
          </Link>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="grid gap-4 sm:grid-cols-2 mb-6">
          <select className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" value={filter.status} onChange={(e) => setFilter((prev) => ({ ...prev, status: e.target.value }))}>
            <option value="">All Status</option>
            <option value="active">Active</option>
            <option value="inactive">Inactive</option>
            <option value="suspended">Suspended</option>
            <option value="blacklisted">Blacklisted</option>
          </select>
          <input className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" placeholder="Search name, company, email..." value={filter.search} onChange={(e) => setFilter((prev) => ({ ...prev, search: e.target.value }))} />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Supplier</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Contact</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Phone</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Credit Limit</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Outstanding</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Status</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {suppliers.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-500">No suppliers found.</td></tr>
              ) : (
                suppliers.map((s) => (
                  <tr key={s._id} className="group hover:bg-slate-50">
                    <td className="px-5 py-3">
                      <div className="font-semibold text-slate-900">{s.name || "—"}</div>
                      <div className="text-xs text-slate-500">{s.companyName || "—"}</div>
                      <div className="text-xs text-slate-500">{s.contactPerson || "—"}</div>
                    </td>
                    <td className="px-5 py-3 text-slate-600">{s.email || "—"}</td>
                    <td className="px-5 py-3 text-slate-600">{s.phone || "—"}</td>
                    <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {money(s.creditLimit || 0)}</td>
                    <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {money(s.outstandingBalance || 0)}</td>
                    <td className="px-5 py-3">
                      <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${STATUS_MAP[s.status] || "bg-slate-100 text-slate-600"}`}>
                        {s.status}
                      </span>
                    </td>
                    <td className="px-5 py-3">
                      <div className="flex gap-1">
                        <Link to={`/admin/suppliers/${s._id}`} className="text-xs text-emerald-600 hover:underline font-medium">View</Link>
                        <Link to={`/admin/suppliers/${s._id}/edit`} className="text-xs text-blue-600 hover:underline font-medium">Edit</Link>
                      </div>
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
