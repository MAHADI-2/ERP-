import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, RefreshCw, X } from "lucide-react";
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
  const [createOpen, setCreateOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState("");
  const [supplierForm, setSupplierForm] = useState({
    name: "",
    companyName: "",
    contactPerson: "",
    phone: "",
    email: "",
    businessAddress: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter.status) params.set("status", filter.status);
      if (filter.search) params.set("search", filter.search);
      const { data } = await API.get(`/suppliers?${params}`);
      const payload = data?.data ?? data;
      setSuppliers(Array.isArray(payload.items) ? payload.items : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load suppliers");
    } finally {
      setLoading(false);
    }
  }, [filter.status, filter.search]);

  const openCreate = () => {
    setCreateError("");
    setSupplierForm({
      name: "",
      companyName: "",
      contactPerson: "",
      phone: "",
      email: "",
      businessAddress: "",
    });
    setCreateOpen(true);
  };

  const createSupplier = async (event) => {
    event.preventDefault();
    setCreating(true);
    setCreateError("");
    const body = {
      name: supplierForm.name.trim(),
      companyName: supplierForm.companyName.trim(),
      contactPerson: supplierForm.contactPerson.trim(),
      phone: supplierForm.phone.trim(),
      businessAddress: supplierForm.businessAddress.trim(),
      status: "active",
    };
    if (supplierForm.email.trim()) body.email = supplierForm.email.trim();
    try {
      await API.post("/suppliers", body);
      setCreateOpen(false);
      await load();
    } catch (err) {
      setCreateError(err.response?.data?.message || err.message || "Unable to create supplier");
    } finally {
      setCreating(false);
    }
  };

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
          <button type="button" onClick={openCreate} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 flex items-center gap-2">
            <Plus className="h-4 w-4" /> Add Supplier
          </button>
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

        {createOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6">
            <button type="button" className="fixed inset-0 bg-slate-950/50" aria-label="Close supplier form" onClick={() => setCreateOpen(false)} />
            <form onSubmit={createSupplier} className="relative max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-5 shadow-2xl sm:p-7">
              <div className="mb-5 flex items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl font-bold text-slate-900">Add supplier</h2>
                  <p className="mt-1 text-sm text-slate-500">The supplier will be active and available when creating a PO.</p>
                </div>
                <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100" aria-label="Close">
                  <X className="h-5 w-5" />
                </button>
              </div>
              {createError && <p role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{createError}</p>}
              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-sm font-medium text-slate-700">
                  Supplier name *
                  <input required value={supplierForm.name} onChange={(event) => setSupplierForm((current) => ({ ...current, name: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Company name *
                  <input required value={supplierForm.companyName} onChange={(event) => setSupplierForm((current) => ({ ...current, companyName: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Contact person
                  <input value={supplierForm.contactPerson} onChange={(event) => setSupplierForm((current) => ({ ...current, contactPerson: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Phone *
                  <input required value={supplierForm.phone} onChange={(event) => setSupplierForm((current) => ({ ...current, phone: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Email
                  <input type="email" value={supplierForm.email} onChange={(event) => setSupplierForm((current) => ({ ...current, email: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5" />
                </label>
                <label className="block text-sm font-medium text-slate-700">
                  Business address
                  <input value={supplierForm.businessAddress} onChange={(event) => setSupplierForm((current) => ({ ...current, businessAddress: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2.5" />
                </label>
              </div>
              <div className="mt-6 flex justify-end gap-2">
                <button type="button" onClick={() => setCreateOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm text-slate-700">Cancel</button>
                <button type="submit" disabled={creating} className="rounded-lg bg-emerald-700 px-5 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {creating ? "Saving..." : "Create active supplier"}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    </div>
  );
}
