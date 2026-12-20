import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import {
  Plus, Trash2, Edit, X, RefreshCw, AlertTriangle, Building,
  Building2, Warehouse, List, CreditCard, Globe, Coins, MapPin, Truck, Settings,
} from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { formatObjectLabel } from "../../utils/displayValue";

const ICONS = {
  Building, Building2, Warehouse, List, CreditCard, Globe, Coins, MapPin, Truck, Settings,
};
const resolveIcon = (name) => ICONS[name] || List;

const moneyKeys = ["amount", "price", "cost", "total", "fee", "revenue", "balance", "discount", "tax", "shipping", "rate", "value", "threshold"];
const isMoneyKey = (k) => moneyKeys.some((m) => k.toLowerCase().includes(m));
const fmtMoney = (n) => {
  const v = Number(n);
  return Number.isFinite(v) ? v.toLocaleString("en-BD", { minimumFractionDigits: 2 }) : n;
};
const fmtVal = (k, v) => {
  if (v === null || v === undefined) return "—";
  if (typeof v === "object") return formatObjectLabel(v);
  return isMoneyKey(k) ? fmtMoney(v) : String(v);
};

const EMPTY = {};

const RESOURCE_CONFIG = {
  "categories-brands": {
    title: "Categories & Brands", icon: "List", api: "categories",
    fields: [
      { key: "name", label: "Name", type: "text", required: true },
      { key: "slug", label: "Slug", type: "text", required: true },
      { key: "description", label: "Description", type: "text" },
      { key: "isActive", label: "Active", type: "boolean", defaultValue: true },
    ],
  },
  companies: {
    title: "Companies", icon: "Building", api: "companies",
    fields: [
      { key: "name", label: "Company Name", type: "text", required: true },
      { key: "legalName", label: "Legal Name", type: "text" },
      { key: "tradingName", label: "Trading Name", type: "text" },
      { key: "registrationNumber", label: "Registration No.", type: "text" },
      { key: "taxId", label: "Tax ID / TIN / VAT", type: "text" },
      { key: "contactEmail", label: "Contact Email", type: "text" },
      { key: "contactPhone", label: "Contact Phone", type: "text" },
      { key: "website", label: "Website", type: "text" },
      { key: "defaultCurrency", label: "Default Currency", type: "text", defaultValue: "BDT" },
      { key: "country", label: "Country", type: "text", defaultValue: "Bangladesh" },
      { key: "language", label: "Language", type: "text", defaultValue: "en" },
      { key: "isActive", label: "Active", type: "boolean", defaultValue: true },
    ],
  },
  branches: {
    title: "Branches", icon: "Building2", api: "branches",
    fields: [
      { key: "company", label: "Company", type: "ref", refApi: "companies", required: true },
      { key: "name", label: "Branch Name", type: "text", required: true },
      { key: "code", label: "Branch Code", type: "text", required: true },
      { key: "legalName", label: "Legal Name", type: "text" },
      { key: "registrationNumber", label: "Registration No.", type: "text" },
      { key: "taxId", label: "Tax ID / TIN / VAT", type: "text" },
      { key: "contactEmail", label: "Contact Email", type: "text" },
      { key: "contactPhone", label: "Contact Phone", type: "text" },
      { key: "division", label: "Division", type: "ref", refApi: "regions/divisions", required: true },
      { key: "district", label: "District", type: "ref", refApi: "regions/districts", required: true },
      { key: "upazila", label: "Upazila", type: "ref", refApi: "regions/upazilas" },
      { key: "city", label: "City", type: "text", required: true },
      { key: "isActive", label: "Active", type: "boolean", defaultValue: true },
    ],
  },
  warehouses: {
    title: "Warehouses", icon: "Warehouse", api: "regions/warehouses",
    fields: [
      { key: "company", label: "Company", type: "ref", refApi: "companies" },
      { key: "branch", label: "Branch", type: "ref", refApi: "branches" },
      { key: "name", label: "Warehouse Name", type: "text", required: true },
      { key: "code", label: "Warehouse Code", type: "text", required: true },
      { key: "division", label: "Division", type: "ref", refApi: "regions/divisions", required: true },
      { key: "district", label: "District", type: "ref", refApi: "regions/districts", required: true },
      { key: "upazila", label: "Upazila", type: "ref", refApi: "regions/upazilas" },
      { key: "address", label: "Address", type: "text", required: true },
      { key: "phone", label: "Phone", type: "text" },
      { key: "email", label: "Email", type: "text" },
      { key: "isActive", label: "Active", type: "boolean", defaultValue: true },
    ],
  },
  departments: {
    title: "Departments", icon: "List", api: "departments",
    fields: [
      { key: "company", label: "Company", type: "ref", refApi: "companies", required: true },
      { key: "name", label: "Department Name", type: "text", required: true },
      { key: "code", label: "Department Code", type: "text", required: true },
      { key: "description", label: "Description", type: "text" },
      { key: "isActive", label: "Active", type: "boolean", defaultValue: true },
    ],
  },
  settings: {
    title: "System Settings", icon: "Settings", api: "settings",
    fields: [
      { key: "company", label: "Company", type: "ref", refApi: "companies", required: true },
      { key: "key", label: "Setting Key", type: "text", required: true },
      { key: "value", label: "Value", type: "text", required: true },
      { key: "type", label: "Type", type: "select", options: ["string", "number", "boolean", "json"], required: true, defaultValue: "string" },
      { key: "category", label: "Category", type: "text" },
      { key: "description", label: "Description", type: "text" },
      { key: "isEditable", label: "Editable", type: "boolean", defaultValue: true },
      { key: "isActive", label: "Active", type: "boolean", defaultValue: true },
    ],
  },
  currencies: {
    title: "Currencies", icon: "Coins", api: "currencies",
    fields: [
      { key: "company", label: "Company", type: "ref", refApi: "companies", required: true },
      { key: "code", label: "Currency Code", type: "text", required: true },
      { key: "name", label: "Currency Name", type: "text", required: true },
      { key: "symbol", label: "Symbol", type: "text" },
      { key: "isBase", label: "Base Currency", type: "boolean" },
      { key: "exchangeRateToBase", label: "Exchange Rate to Base", type: "number", defaultValue: 1 },
      { key: "isActive", label: "Active", type: "boolean", defaultValue: true },
    ],
  },
  taxes: {
    title: "Tax Configuration", icon: "CreditCard", api: "taxes",
    fields: [
      { key: "company", label: "Company", type: "ref", refApi: "companies", required: true },
      { key: "name", label: "Tax Name", type: "text", required: true },
      { key: "code", label: "Tax Code", type: "text", required: true },
      { key: "type", label: "Type", type: "select", options: ["percent", "fixed"], required: true, defaultValue: "percent" },
      { key: "value", label: "Value", type: "number", required: true },
      { key: "appliesTo", label: "Applies To", type: "select", options: ["all", "product-category", "product", "shipping", "services"], required: true, defaultValue: "all" },
      { key: "country", label: "Country", type: "text" },
      { key: "division", label: "Division", type: "ref", refApi: "regions/divisions" },
      { key: "district", label: "District", type: "ref", refApi: "regions/districts" },
      { key: "isInclusive", label: "Tax Inclusive", type: "boolean" },
      { key: "isActive", label: "Active", type: "boolean", defaultValue: true },
    ],
  },
  countries: {
    title: "Country Configuration", icon: "Globe", api: "countries",
    fields: [
      { key: "company", label: "Company", type: "ref", refApi: "companies", required: true },
      { key: "code", label: "Country Code (ISO)", type: "text", required: true },
      { key: "name", label: "Country Name", type: "text", required: true },
      { key: "phoneFormat", label: "Phone Format", type: "text" },
      { key: "addressFormat", label: "Address Format", type: "text" },
      { key: "language", label: "Language", type: "text", defaultValue: "en" },
      { key: "currency", label: "Default Currency", type: "text" },
      { key: "taxRegime", label: "Tax Regime", type: "text" },
      { key: "isActive", label: "Active", type: "boolean", defaultValue: true },
    ],
  },
  "shipping-zones": {
    title: "Shipping Zones", icon: "Truck", api: "shipping-zones",
    fields: [
      { key: "company", label: "Company", type: "ref", refApi: "companies", required: true },
      { key: "name", label: "Zone Name", type: "text", required: true },
      { key: "code", label: "Zone Code", type: "text", required: true },
      { key: "description", label: "Description", type: "text" },
      { key: "countries", label: "Countries (ISO, comma sep.)", type: "text" },
      { key: "shippingCost", label: "Shipping Cost", type: "number", defaultValue: 0 },
      { key: "freeShippingThreshold", label: "Free Shipping Threshold", type: "number", defaultValue: 0 },
      { key: "estimatedDeliveryDays", label: "Est. Delivery Days", type: "number", defaultValue: 0 },
      { key: "isActive", label: "Active", type: "boolean", defaultValue: true },
    ],
  },
  divisions: {
    title: "Divisions", icon: "MapPin", api: "regions/divisions",
    fields: [
      { key: "name", label: "Division Name", type: "text", required: true },
      { key: "code", label: "Division Code", type: "text" },
      { key: "isActive", label: "Active", type: "boolean", defaultValue: true },
    ],
  },
  districts: {
    title: "Districts", icon: "MapPin", api: "regions/districts",
    fields: [
      { key: "division", label: "Division", type: "ref", refApi: "regions/divisions", required: true },
      { key: "name", label: "District Name", type: "text", required: true },
      { key: "code", label: "District Code", type: "text" },
      { key: "isActive", label: "Active", type: "boolean", defaultValue: true },
    ],
  },
  upazilas: {
    title: "Upazilas", icon: "MapPin", api: "regions/upazilas",
    fields: [
      { key: "district", label: "District", type: "ref", refApi: "regions/districts", required: true },
      { key: "name", label: "Upazila Name", type: "text", required: true },
      { key: "code", label: "Upazila Code", type: "text" },
      { key: "isActive", label: "Active", type: "boolean", defaultValue: true },
    ],
  },
};

export default function AdminResource({ resource: resourceProp }) {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const { resource } = useParams();
  const resolvedResource = resourceProp || resource;
  const cfg = RESOURCE_CONFIG[resolvedResource] || EMPTY;
  const apiPath = cfg.api || resolvedResource;

  const [rows, setRows] = useState([]);
  const [refs, setRefs] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({});
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const mounted = useRef(true);

  const defaultForm = () => {
    const f = {};
    for (const field of cfg.fields || []) {
      if (field.defaultValue !== undefined) f[field.key] = field.defaultValue;
      else if (field.type === "number") f[field.key] = "";
      else if (field.type === "boolean") f[field.key] = false;
      else f[field.key] = "";
    }
    return f;
  };

  const loadRefs = useCallback(async () => {
    const refApis = {};
    for (const field of cfg.fields || []) {
      if (field.refApi && !refApis[field.refApi]) refApis[field.refApi] = field.refApi;
    }
    const loaded = {};
    await Promise.all(
      Object.entries(refApis).map(async ([key, api]) => {
        try {
          const res = await API.get(`/${api}?limit=100`);
          const data = res.data?.data ?? res.data;
          const arr = Array.isArray(data) ? data : Array.isArray(data.items) ? data.items : Array.isArray(data.data) ? data.data : [];
          loaded[api] = arr.map((r) => ({
            id: r._id,
            label: r.name || r.code || String(r._id),
            divisionId: r.division?._id || r.division || "",
            districtId: r.district?._id || r.district || "",
          }));
        } catch { loaded[api] = []; }
      })
    );
    if (mounted.current) setRefs(loaded);
  }, [cfg.fields]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await API.get(`/${apiPath}`);
      const data = res.data?.data ?? res.data;
      let arr = [];
      if (Array.isArray(data)) arr = data;
      else if (data && Array.isArray(data.items)) arr = data.items;
      else if (data && Array.isArray(data.products)) arr = data.products;
      else if (data && Array.isArray(data.rows)) arr = data.rows;
      else if (data && Array.isArray(data.data)) arr = data.data;
      else if (data && typeof data === "object") arr = [data];
      if (mounted.current) setRows(arr);
    } catch (err) {
      if (!mounted.current) return;
      setError(err.response?.data?.message || err.message || "Unable to load data.");
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [apiPath]);

  useEffect(() => {
    mounted.current = true;
    const role = String(userInfo?.role || "").toLowerCase();
    if (!userInfo || role === "user" || role === "customer") {
      navigate(role === "user" || role === "customer" ? "/" : "/login");
      return;
    }
    load();
    loadRefs();
    return () => { mounted.current = false; };
  }, [userInfo, navigate, load, loadRefs]);

  const fieldLabel = (key) => {
    const f = (cfg.fields || []).find((f) => f.key === key);
    return f ? f.label : key.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
  };

  const openForm = (edit = false, row = null) => {
    setEditing(edit);
    if (!edit) {
      setForm(defaultForm());
    } else {
      const normalized = { ...row };
      if (apiPath === "branches" && row.address) {
        normalized.division = row.address.division?._id || row.address.division || "";
        normalized.district = row.address.district?._id || row.address.district || "";
        normalized.upazila = row.address.upazila?._id || row.address.upazila || "";
        normalized.city = row.address.city || "";
      }
      for (const field of cfg.fields || []) {
        if (field.refApi) {
          const value = normalized[field.key];
          normalized[field.key] = value && typeof value === "object"
            ? (value._id || value.id || "")
            : (value || "");
        }
      }
      setForm(normalized);
    }
    setFormErrors({});
    setFormOpen(true);
  };

  const setField = (key, value) => {
    setForm((p) => {
      const next = { ...p, [key]: value };
      if (key === "division") {
        next.district = "";
        next.upazila = "";
      } else if (key === "district") {
        next.upazila = "";
      }
      return next;
    });
    setFormErrors((p) => ({ ...p, [key]: null }));
  };

  const validate = () => {
    const errs = {};
    for (const field of cfg.fields || []) {
      if (field.required) {
        const v = form[field.key];
        if (v === null || v === undefined || v === "" || (typeof v === "boolean" && v === false && field.type !== "boolean")) {
          errs[field.key] = `${fieldLabel(field.key)} is required`;
        }
      }
    }
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const save = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      const payload = { ...form };
      // coerce booleans/numbers
      for (const field of cfg.fields || []) {
        if (field.type === "boolean") payload[field.key] = payload[field.key] === true || payload[field.key] === "true";
        else if (field.type === "number") payload[field.key] = payload[field.key] === "" ? undefined : Number(payload[field.key]);
        else if (field.refApi) {
          const sel = payload[field.key];
          if (sel && typeof sel === "object") payload[field.key] = sel._id || sel.id || "";
          else payload[field.key] = sel || "";
        }
      }
      if (apiPath === "branches") {
        payload.address = {
          ...(payload.address && typeof payload.address === "object" ? payload.address : {}),
          division: payload.division || "",
          district: payload.district || "",
          upazila: payload.upazila || undefined,
          city: payload.city || "",
        };
        delete payload.division;
        delete payload.district;
        delete payload.upazila;
        delete payload.city;
      }
      if (editing) {
        await API.put(`/${apiPath}/${form._id}`, payload);
      } else {
        await API.post(`/${apiPath}`, payload);
      }
      setFormOpen(false);
      load();
    } catch (err) {
      const msg = err.response?.data?.message || err.message || "Save failed";
      // show on first field if server error
      setFormErrors((p) => ({ ...p, _server: msg }));
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id) => {
    if (!window.confirm("Delete this record? This cannot be undone.")) return;
    setDeletingId(id);
    try {
      await API.delete(`/${apiPath}/${id}`);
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

  const keys = rows.length ? (cfg.fields || []).map((f) => f.key) : [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
      <div className="flex items-center justify-between mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{cfg.title}</h1>
          <p className="text-sm text-slate-500">{rows.length} record{rows.length !== 1 ? "s" : ""}</p>
        </div>
        <button
          onClick={() => openForm(false)}
          className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
        >
          <Plus className="w-4 h-4" /> Add {cfg.title.slice(0, -1)}
        </button>
      </div>

      {error && (
        <div role="alert" className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
      )}

      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-hidden">
        <table className="w-full text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              {keys.map((k) => (
                <th key={k} className="px-4 py-3 font-semibold text-slate-600 uppercase tracking-wider text-xs">{fieldLabel(k)}</th>
              ))}
              <th className="px-4 py-3 font-semibold text-slate-600 uppercase tracking-wider text-xs" style={{ width: "110px" }}>Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => (
              <tr key={row._id} className="hover:bg-slate-25/50 transition">
                {keys.map((k) => (
                  <td key={k} className="px-4 py-3 text-slate-700 truncate max-w-[220px]">{fmtVal(k, row[k])}</td>
                ))}
                <td className="px-4 py-3">
                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => openForm(true, row)}
                      className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition" title="Edit"
                    >
                      <Edit className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => handleDelete(row._id)}
                      disabled={deletingId === row._id}
                      className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition" title="Delete"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={String(keys.length + 1)} className="px-4 py-12 text-center text-slate-500 text-sm">
                  No records found. Add one to get started.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Form modal */}
      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={() => setFormOpen(false)} />
          <div className="relative w-full max-w-2xl mx-auto p-4 sm:p-6">
            <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 sm:p-8 max-h-[90vh] overflow-y-auto">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900">
                  {editing ? "Edit" : "Add"} {cfg.title.slice(0, -1)}
                </h2>
                <button onClick={() => setFormOpen(false)} className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100">
                  <X className="w-5 h-5" />
                </button>
              </div>
              {formErrors._server && (
                <div className="mb-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{formErrors._server}</div>
              )}
              <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
                {cfg.fields.map((field) => (
                  <div key={field.key} className="col-span-2 sm:col-span-1">
                    <label className="block text-xs font-semibold text-slate-600 mb-1">
                      {fieldLabel(field.key)}{field.required ? " *" : ""}
                    </label>
                    {field.type === "boolean" ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={form[field.key] === true}
                          onChange={(e) => setField(field.key, e.target.checked)}
                          className="rounded text-emerald-600 focus:ring-emerald-500"
                        />
                        <span className="text-sm text-slate-600">{field.label}</span>
                      </div>
                    ) : field.type === "select" ? (
                      <select
                        value={form[field.key] || ""}
                        onChange={(e) => setField(field.key, e.target.value)}
                        className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                      >
                        {(field.options || []).map((o) => (
                          <option key={o} value={o}>{o}</option>
                        ))}
                      </select>
                    ) : field.refApi ? (
                      <select
                        value={form[field.key] || ""}
                        onChange={(e) => {
                          const sel = refs[field.refApi]?.find((r) => String(r.id) === String(e.target.value)) || {};
                          setField(field.key, sel.id || e.target.value);
                        }}
                        className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                      >
                        <option value="">Select {field.label}</option>
                        {(refs[field.refApi] || []).filter((r) => {
                          if (field.key === "district") return !form.division || String(r.divisionId) === String(form.division);
                          if (field.key === "upazila") return !form.district || String(r.districtId) === String(form.district);
                          return true;
                        }).map((r) => (
                          <option key={r.id} value={r.id}>{r.label}</option>
                        ))}
                      </select>
                    ) : (
                      <input
                        type={field.type === "number" ? "number" : "text"}
                        value={form[field.key] || ""}
                        onChange={(e) => setField(field.key, e.target.value)}
                        className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                        placeholder={field.required ? "required" : ""}
                      />
                    )}
                    {formErrors[field.key] && (
                      <p className="mt-1 text-xs text-rose-600">{formErrors[field.key]}</p>
                    )}
                  </div>
                ))}
                <div className="col-span-2 pt-4 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setFormOpen(false)}
                    className="px-4 py-2.5 rounded-lg text-sm text-slate-600 hover:bg-slate-100"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60"
                  >
                    {saving ? "Saving..." : editing ? "Save changes" : "Create"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
