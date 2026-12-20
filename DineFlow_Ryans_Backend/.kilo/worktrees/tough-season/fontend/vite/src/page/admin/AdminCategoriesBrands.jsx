import { useEffect, useState } from "react";
import { Plus, RefreshCw, Trash2, Edit2, X } from "lucide-react";
import API from "../../services/api";

const CATEGORY_FIELDS = [
  { key: "name", label: "Category Name", required: true },
  { key: "slug", label: "Category Slug", required: true },
  { key: "description", label: "Description" },
];

const BRAND_FIELDS = [
  { key: "name", label: "Brand Name", required: true },
  { key: "slug", label: "Brand Slug", required: true },
  { key: "description", label: "Description" },
  { key: "website", label: "Website" },
  { key: "country", label: "Country" },
];

export default function AdminCategoriesBrands() {
  const [tab, setTab] = useState("categories");
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState({});
  const [saving, setSaving] = useState(false);

  const fields = tab === "categories" ? CATEGORY_FIELDS : BRAND_FIELDS;
  const apiPath = tab === "categories" ? "categories" : "brands";

  const load = async (activeTab = tab) => {
    setLoading(true);
    setError("");
    try {
      const path = activeTab === "categories" ? "/categories" : "/brands";
      const res = await API.get(path);
      const payload = res.data?.data ?? res.data;
      const items = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.items)
          ? payload.items
          : Array.isArray(payload?.data)
            ? payload.data
            : [];
      setRows(items);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => { load(tab); }, [tab]);

  const openCreate = () => {
    setEditing(null);
    setForm(tab === "categories"
      ? { name: "", slug: "", description: "", isActive: true, isTopCategory: false }
      : { name: "", slug: "", description: "", website: "", country: "", isFeatured: false, isActive: true });
    setModalOpen(true);
  };

  const openEdit = (row) => {
    setEditing(row);
    setForm({ ...row });
    setModalOpen(true);
  };

  const setField = (key, value) => setForm((current) => ({ ...current, [key]: value }));

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    try {
      const payload = { ...form };
      for (const key of ["isActive", "isTopCategory", "isFeatured"]) {
        if (key in payload) payload[key] = payload[key] === true;
      }
      if (editing) {
        await API.put(`/${apiPath}/${editing._id}`, payload);
      } else {
        await API.post(`/${apiPath}`, payload);
      }
      setModalOpen(false);
      await load(tab);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row) => {
    if (!window.confirm(`Delete ${row.name}?`)) return;
    try {
      await API.delete(`/${apiPath}/${row._id}`);
      await load(tab);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Delete failed");
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
      <div className="mb-6 flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Categories & Brands</h1>
          <p className="text-sm text-slate-500">Manage categories and brands separately.</p>
        </div>
        <button onClick={openCreate} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white">
          <Plus className="h-4 w-4" /> Add {tab === "categories" ? "Category" : "Brand"}
        </button>
      </div>

      <div className="mb-4 flex gap-2">
        <button onClick={() => setTab("categories")} className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === "categories" ? "bg-emerald-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>Categories</button>
        <button onClick={() => setTab("brands")} className={`rounded-lg px-4 py-2 text-sm font-semibold ${tab === "brands" ? "bg-emerald-600 text-white" : "border border-slate-200 bg-white text-slate-600"}`}>Brands</button>
      </div>

      {error && <div role="alert" className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      {loading ? (
        <div className="py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading {tab}...</p></div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-slate-200 bg-slate-50">
              <tr>
                <th className="px-4 py-3 text-xs font-semibold uppercase text-slate-500">Name</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase text-slate-500">Slug</th>
                <th className="px-4 py-3 text-xs font-semibold uppercase text-slate-500">Status</th>
                <th className="px-4 py-3 text-right text-xs font-semibold uppercase text-slate-500">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rows.map((row) => (
                <tr key={row._id}>
                  <td className="px-4 py-3 font-semibold text-slate-900">{row.name}</td>
                  <td className="px-4 py-3 text-slate-600">{row.slug}</td>
                  <td className="px-4 py-3">
                    <span className={`rounded-full px-2 py-1 text-xs font-semibold ${row.isActive ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{row.isActive ? "Active" : "Inactive"}</span>
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex justify-end gap-2">
                      <button onClick={() => openEdit(row)} className="rounded p-1.5 text-slate-400 hover:bg-emerald-50 hover:text-emerald-600" title="Edit"><Edit2 className="h-4 w-4" /></button>
                      <button onClick={() => remove(row)} className="rounded p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600" title="Delete"><Trash2 className="h-4 w-4" /></button>
                    </div>
                  </td>
                </tr>
              ))}
              {rows.length === 0 && <tr><td colSpan={4} className="px-4 py-12 text-center text-slate-500">No {tab} found.</td></tr>}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setModalOpen(false)} />
          <div className="relative w-full max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">{editing ? "Edit" : "Add"} {tab === "categories" ? "Category" : "Brand"}</h2>
              <button onClick={() => setModalOpen(false)} className="rounded p-1 text-slate-400"><X className="h-5 w-5" /></button>
            </div>
            <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
              {fields.map((field) => (
                <div key={field.key}>
                  <label className="mb-1 block text-xs font-semibold text-slate-600">{field.label}{field.required ? " *" : ""}</label>
                  <input
                    value={form[field.key] || ""}
                    onChange={(event) => setField(field.key, event.target.value)}
                    required={field.required}
                    className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm"
                  />
                </div>
              ))}
              <label className="flex items-center gap-2 text-sm text-slate-600">
                <input type="checkbox" checked={form.isActive !== false} onChange={(event) => setField("isActive", event.target.checked)} />
                Active
              </label>
              {tab === "categories" ? (
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  <input type="checkbox" checked={form.isTopCategory === true} onChange={(event) => setField("isTopCategory", event.target.checked)} />
                  Top category
                </label>
              ) : (
                <label className="flex items-center gap-2 text-sm text-slate-600">
                  <input type="checkbox" checked={form.isFeatured === true} onChange={(event) => setField("isFeatured", event.target.checked)} />
                  Featured
                </label>
              )}
              <div className="sm:col-span-2 flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setModalOpen(false)} className="px-4 py-2 text-sm text-slate-600">Cancel</button>
                <button type="submit" disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white">{saving ? "Saving..." : "Create"}</button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
