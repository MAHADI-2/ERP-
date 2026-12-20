import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Plus, Trash2, Search, RefreshCw, AlertTriangle, X, Eye, } from "lucide-react";
import API from "../../services/api";
import { formatObjectLabel } from "../../utils/displayValue";
import { useWorkspace } from "../../context/WorkspaceContext";

const moneyKeys = ["amount", "price", "cost", "total", "fee", "revenue", "balance", "discount", "tax", "shipping", "purchasecost", "rate", "value", "threshold"];
const dateKeys = ["at", "date", "on", "time", "expires", "createdat", "updatedat"];
const skipKeys = ["__v", "password", "otpHash", "otpExpires"];
const isMoneyKey = (k) => moneyKeys.some((m) => k.toLowerCase().includes(m));
const isDateKey = (k) => dateKeys.some((m) => k.toLowerCase().includes(m));
const fmtMoney = (n) => {
  const v = Number(n);
  return Number.isFinite(v) ? "BDT " + v.toLocaleString("en-BD", { minimumFractionDigits: 2 }) : String(n);
};
const fmtDate = (v) => {
  if (!v) return "—";
  const date = new Date(v);
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return date.toLocaleString("en-BD", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return date.toISOString();
  }
};
const fmtVal = (k, v) => {
  if (v === null || v === undefined) return <span className="text-slate-400 italic">—</span>;
  if (typeof v === "object") return <span className="text-slate-700">{formatObjectLabel(v)}</span>;
  if (isMoneyKey(k)) return <span className="font-mono text-emerald-700">{fmtMoney(v)}</span>;
  if (isDateKey(k) || (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v))) return <span className="font-mono text-slate-600">{fmtDate(v)}</span>;
  if (k.toLowerCase() === "action" && String(v).trim().toLowerCase() === "invalid date") return <span className="text-slate-500">Unknown action</span>;
  return <span className="font-mono text-slate-600">{String(v)}</span>;
};

const RESOURCE_MAP = {
  products: { api: "products", title: "Products" },
  "categories-brands": { api: "categories", title: "Categories & Brands" },
  inventory: { api: "inventory", title: "Inventory" },
  purchase: { api: "purchase-requests", title: "Purchase Requests" },
  "purchase-requests": { api: "purchase-requests", title: "Purchase Requests" },
  "purchase-orders": { api: "purchase-orders", title: "Purchase Orders" },
  grns: { api: "grns", title: "Goods Received Notes" },
  orders: { api: "orders/admin/all", title: "Orders" },
  shipments: { api: "shipments", title: "Shipments" },
  finance: { api: "finance/comprehensive", title: "Finance" },
  refunds: { api: "refunds", title: "Refunds" },
  "cod-settlements": { api: "cod-settlements", title: "COD Settlements" },
  returns: { api: "returns", title: "Returns" },
  "warranty-claims": { api: "warranty/admin/all", title: "Warranty Claims" },
  suppliers: { api: "suppliers", title: "Suppliers" },
  expenses: { api: "expenses", title: "Expenses" },
  coupons: { api: "coupons", title: "Coupons", managePermission: "coupon.manage" },
  customers: { api: "customers", title: "Customers" },
  "support-tickets": { api: "support-tickets", title: "Support Tickets" },
  marketing: { api: "campaigns", title: "Marketing Campaigns" },
  directives: { api: "directives", title: "Internal Directives" },
  "audit-log": { api: "audit-logs", title: "Audit Log" },
  companies: { api: "companies", title: "Companies" },
  branches: { api: "branches", title: "Branches" },
  warehouses: { api: "regions/warehouses", title: "Warehouses" },
  departments: { api: "departments", title: "Departments" },
  employees: { api: "employees", title: "Employees" },
  "roles-permissions": { api: "permissions", title: "Roles & Permissions" },
  settings: { api: "settings", title: "System Settings" },
  "chart-of-accounts": { api: "chart-of-accounts", title: "Chart of Accounts" },
  "journal-entries": { api: "journal-entries", title: "Journal Entries" },
  couriers: { api: "couriers", title: "Courier Providers" },
  "stock-transfers": { api: "inventory", title: "Stock Transfers" },
  "stock-adjustments": { api: "inventory/movements", title: "Stock Movements" },
  "pick-list": { api: "picking-instructions", title: "Pick List" },
  pack: { api: "orders/admin/all", title: "Pack Queue" },
  dispatch: { api: "shipments", title: "Dispatch Queue" },
  reports: { api: "staff/reports", title: "Reports" },
  "period-close": { api: "staff/period-close", title: "Period Close" },
  payments: { api: "staff/payments", title: "Payments" },
  visits: { api: "staff/visits", title: "Customer Visits" },
  targets: { api: "staff/targets", title: "Sales Targets" },
  tasks: { api: "tasks", title: "My Tasks" },
  notifications: { api: "notifications", title: "Notifications" },
};

const createFieldLabel = (k) => k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()).replace(/_/g, " ");

export default function ResourcePage() {
  const { resource } = useParams();
  const cfg = RESOURCE_MAP[resource] || { api: resource, title: resource };
  const { permissions } = useWorkspace();
  const canManage = !cfg.managePermission || permissions.includes(cfg.managePermission);
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [filtered, setFiltered] = useState([]);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState({});
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await API.get(`/${cfg.api}`);
      const data = res.data?.data ?? res.data;
      let arr = [];
      if (Array.isArray(data)) arr = data;
      else if (data && Array.isArray(data.items)) arr = data.items;
      else if (data && Array.isArray(data.products)) arr = data.products;
      else if (data && Array.isArray(data.rows)) arr = data.rows;
      else if (data && Array.isArray(data.data)) arr = data.data;
      else if (data && typeof data === "object") arr = [data];
      arr = arr.filter((row) => row && typeof row === "object" && !Array.isArray(row));
      if (mounted.current) { setRows(arr); setFiltered(arr); }
    } catch (err) {
      if (!mounted.current) return;
      setError(err.response?.data?.message || err.message || "Unable to load data.");
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [cfg.api]);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => { mounted.current = false; };
  }, [load]);

  useEffect(() => {
    if (!query) { setFiltered(rows); return; }
    const q = query.toLowerCase();
    setFiltered(rows.filter((r) => Object.values(r).some((v) => v != null && String(v).toLowerCase().includes(q))));
  }, [query, rows]);

  const keys = rows.length ? Object.keys(rows[0]).filter((k) => !skipKeys.includes(k)) : [];

  const resetForm = () => {
    const f = {};
    for (const k of keys) { f[k] = ""; }
    setForm(f);
    setFormErrors({});
  };

  const handleChange = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));

  const validate = () => {
    const errs = {};
    for (const k of keys) {
      if (k === "_id" || k === "id") continue;
      if (form[k] === null || form[k] === undefined || form[k] === "") errs[k] = `${createFieldLabel(k)} is required`;
    }
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const save = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      await API.post(`/${cfg.api}`, form);
      setFormOpen(false);
      load();
    } catch (err) {
      setFormErrors((p) => ({ ...p, _server: err.response?.data?.message || err.message || "Create failed" }));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this record? This cannot be undone.")) return;
    setDeletingId(id);
    try {
      await API.delete(`/${cfg.api}/${id}`);
      load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Delete failed");
    } finally {
      setDeletingId(null);
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-slate-600">Loading {cfg.title}...</p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center rounded-2xl border border-rose-200 bg-rose-50 p-6">
        <AlertTriangle className="mx-auto h-8 w-8 text-rose-500 mb-3" />
        <h2 className="text-lg font-bold text-slate-900 mb-1">Unable to load {cfg.title}</h2>
        <p className="text-sm text-rose-700 mb-4">{error}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] px-2 sm:px-4 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{cfg.title}</h1>
          <p className="text-sm text-slate-500">{filtered.length} record{filtered.length !== 1 ? "s" : ""}</p>
        </div>
        <div className="flex items-center gap-3">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-slate-400" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search..."
              className="w-full h-10 pl-9 pr-4 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
            />
          </div>
          {canManage && (
            <button
              onClick={() => { resetForm(); setFormOpen(true); }}
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="w-4 h-4" /> Add {cfg.title.slice(0, -1)}
            </button>
          )}
        </div>
      </div>

      {error && <div role="alert" className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
        <table className="responsive-table w-full min-w-[720px] text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              {keys.map((k) => (
                <th key={k} className="px-4 py-3 font-semibold text-slate-600 uppercase tracking-wider text-xs">{createFieldLabel(k)}</th>
              ))}
              <th className="px-4 py-3 font-semibold text-slate-600 uppercase tracking-wider text-xs" style={{ width: "110px" }}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={String(keys.length + 1)} className="px-4 py-12 text-center text-slate-500 text-sm">
                  No {cfg.title.toLowerCase()} found. Add one to get started.
                </td>
              </tr>
            ) : (
              filtered.map((row) => (
                <tr key={row._id || row.id} className="hover:bg-slate-25/50 transition">
                  {keys.map((k) => (
                    <td key={k} className="px-4 py-3 text-slate-700 truncate max-w-[240px]">{fmtVal(k, row[k])}</td>
                  ))}
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() => navigate(`/staff/${resource}/${row._id || row.id}`)}
                        className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition" title="View details"
                        aria-label={`View ${cfg.title}`}
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      {canManage && (
                        <button
                          onClick={() => handleDelete(row._id || row.id)}
                          disabled={deletingId === row._id || deletingId === row.id}
                          className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition" title="Delete"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setFormOpen(false)} />
          <div className="relative w-full max-w-2xl mx-auto p-4 sm:p-6">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 sm:p-8 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900">Add {cfg.title.slice(0, -1)}</h2>
                <button onClick={() => setFormOpen(false)} className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100">
                  <X className="w-5 h-5" />
                </button>
              </div>
              {formErrors._server && <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{formErrors._server}</div>}
              <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
                {keys.map((k) => {
                  if (k === "_id" || k === "id") return null;
                  return (
                    <div key={k} className="col-span-2 sm:col-span-1">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">{createFieldLabel(k)} *</label>
                      <input
                        type={isMoneyKey(k) || isDateKey(k) ? "text" : "text"}
                        value={form[k] || ""}
                        onChange={handleChange(k)}
                        className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                        placeholder="required"
                      />
                      {formErrors[k] && <p className="mt-1 text-xs text-rose-600">{formErrors[k]}</p>}
                    </div>
                  );
                })}
                <div className="col-span-2 pt-4 flex justify-end gap-2">
                  <button type="button" onClick={() => setFormOpen(false)} className="px-4 py-2.5 rounded-lg text-sm text-slate-600 hover:bg-slate-100">Cancel</button>
                  <button type="submit" disabled={saving} className="px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60">{saving ? "Creating…" : "Create"}</button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
