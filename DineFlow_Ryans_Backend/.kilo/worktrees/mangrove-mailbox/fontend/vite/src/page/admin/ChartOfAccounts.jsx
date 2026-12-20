import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, Search, X } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useWorkspace } from "../../context/WorkspaceContext";

const EMPTY_FORM = { code: "", name: "", type: "asset", subtype: "", currency: "BDT", parentAccount: "", description: "" };
const ACCOUNT_TYPES = ["asset", "liability", "equity", "revenue", "expense"];

export default function ChartOfAccounts() {
  const { userInfo } = useAuth();
  const { employee, permissions } = useWorkspace();
  const company = employee?.company || userInfo?.company;
  const companyId = typeof company === "object" ? company?._id || company?.id : company;
  const canManage = permissions.includes("finance.manage");
  const [accounts, setAccounts] = useState([]);
  const [search, setSearch] = useState("");
  const [type, setType] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [editing, setEditing] = useState(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (search.trim()) params.set("search", search.trim());
      if (type) params.set("type", type);
      const response = await API.get(`/chart-of-accounts?${params}`);
      const data = response.data?.data;
      setAccounts(Array.isArray(data) ? data : []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to load accounts.");
    } finally {
      setLoading(false);
    }
  }, [search, type]);

  useEffect(() => { load(); }, [load]);

  const detailAccounts = useMemo(() => accounts.filter((account) => !account.parentAccount), [accounts]);
  const startCreate = () => {
    setEditing(null);
    setFormOpen(true);
    setForm(EMPTY_FORM);
    setFormError("");
  };
  const closeForm = () => {
    setEditing(null);
    setFormOpen(false);
    setForm(EMPTY_FORM);
    setFormError("");
  };
  const edit = (account) => {
    setEditing(account);
    setFormOpen(true);
    setForm({
      code: account.code,
      name: account.name,
      type: account.type,
      subtype: account.subtype || "",
      currency: account.currency || "BDT",
      parentAccount: account.parentAccount?._id || account.parentAccount || "",
      description: account.description || "",
    });
    setFormError("");
  };

  const save = async (event) => {
    event.preventDefault();
    setSaving(true);
    setFormError("");
    try {
      const payload = {
        name: form.name,
        subtype: form.subtype,
        currency: form.currency,
        parentAccount: form.parentAccount || null,
        description: form.description,
      };
      if (!editing) {
        await API.post("/chart-of-accounts", { ...payload, code: form.code, type: form.type, company: companyId });
      } else {
        if (!editing.isSystem) Object.assign(payload, { code: form.code, type: form.type });
        await API.put(`/chart-of-accounts/${editing._id}`, payload);
      }
      closeForm();
      await load();
    } catch (requestError) {
      setFormError(requestError.response?.data?.message || requestError.message || "Unable to save account.");
    } finally {
      setSaving(false);
    }
  };

  const deactivate = async (account) => {
    if (!window.confirm(`Deactivate ${account.code} — ${account.name}?`)) return;
    setError("");
    try {
      await API.put(`/chart-of-accounts/${account._id}`, { isActive: false });
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to deactivate account.");
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-slate-900">Chart of Accounts</h1><p className="mt-1 text-sm text-slate-500">Manage the company’s ledger accounts and account hierarchy.</p></div>
        <div className="flex gap-2">
          <button type="button" onClick={load} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"><RefreshCw className="h-4 w-4" />Refresh</button>
          {canManage && <button type="button" onClick={startCreate} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white"><Plus className="h-4 w-4" />New account</button>}
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      {canManage && formOpen && (
        <form onSubmit={save} className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:grid-cols-3">
          <div className="md:col-span-3 flex items-center justify-between">
            <h2 className="font-semibold text-slate-900">{editing ? `Edit ${editing.code}` : "Create account"}</h2>
            <button type="button" onClick={closeForm} aria-label="Close account form"><X className="h-4 w-4 text-slate-500" /></button>
          </div>
          <input required disabled={Boolean(editing?.isSystem)} value={form.code} onChange={(e) => setForm((v) => ({ ...v, code: e.target.value }))} placeholder="Account code" className="rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-100" />
          <input required value={form.name} onChange={(e) => setForm((v) => ({ ...v, name: e.target.value }))} placeholder="Account name" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <select disabled={Boolean(editing?.isSystem)} value={form.type} onChange={(e) => setForm((v) => ({ ...v, type: e.target.value }))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm disabled:bg-slate-100">{ACCOUNT_TYPES.map((value) => <option key={value} value={value}>{value}</option>)}</select>
          <input value={form.subtype} onChange={(e) => setForm((v) => ({ ...v, subtype: e.target.value }))} placeholder="Subtype (optional)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <select value={form.parentAccount} onChange={(e) => setForm((v) => ({ ...v, parentAccount: e.target.value }))} className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
            <option value="">No parent</option>{detailAccounts.filter((item) => item.type === form.type && item._id !== editing?._id).map((item) => <option key={item._id} value={item._id}>{item.code} — {item.name}</option>)}
          </select>
          <input value={form.currency} onChange={(e) => setForm((v) => ({ ...v, currency: e.target.value.toUpperCase() }))} maxLength={3} placeholder="Currency" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <textarea value={form.description} onChange={(e) => setForm((v) => ({ ...v, description: e.target.value }))} placeholder="Description" className="rounded-lg border border-slate-300 px-3 py-2 text-sm md:col-span-2" />
          <div className="flex items-center justify-end gap-2 md:col-span-3">
            {formError && <p role="alert" className="mr-auto text-sm text-rose-700">{formError}</p>}
            <button type="submit" disabled={saving || !companyId && !editing} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Saving…" : editing ? "Save changes" : "Create account"}</button>
          </div>
        </form>
      )}

      <div className="flex flex-wrap gap-2">
        <label className="relative min-w-56 flex-1"><Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search code or name" className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm" /></label>
        <select value={type} onChange={(e) => setType(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 text-sm"><option value="">All account types</option>{ACCOUNT_TYPES.map((value) => <option key={value} value={value}>{value}</option>)}</select>
      </div>

      <section className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? <p className="p-6 text-sm text-slate-500">Loading accounts…</p> : (
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-3">Code</th><th className="px-4 py-3">Account</th><th className="px-4 py-3">Type</th><th className="px-4 py-3">Parent</th><th className="px-4 py-3">Currency</th><th className="px-4 py-3">Status</th>{canManage && <th className="px-4 py-3">Actions</th>}</tr></thead>
            <tbody className="divide-y divide-slate-100">
              {accounts.map((account) => <tr key={account._id}>
                <td className="px-4 py-3 font-mono text-slate-700">{account.code}</td><td className="px-4 py-3 font-medium text-slate-900">{account.name}{account.isSystem && <span className="ml-2 text-xs text-slate-400">System</span>}</td><td className="px-4 py-3 capitalize text-slate-600">{account.type}</td><td className="px-4 py-3 text-slate-600">{account.parentAccount?.name || "—"}</td><td className="px-4 py-3">{account.currency}</td><td className="px-4 py-3"><span className={account.isActive ? "text-emerald-700" : "text-slate-400"}>{account.isActive ? "Active" : "Inactive"}</span></td>
                {canManage && <td className="px-4 py-3"><div className="flex gap-3"><button type="button" onClick={() => edit(account)} className="text-emerald-700 hover:underline">Edit</button>{account.isActive && <button type="button" onClick={() => deactivate(account)} className="text-rose-600 hover:underline">Deactivate</button>}</div></td>}
              </tr>)}
              {!accounts.length && <tr><td colSpan={canManage ? 7 : 6} className="px-4 py-8 text-center text-slate-500">No accounts found.</td></tr>}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
