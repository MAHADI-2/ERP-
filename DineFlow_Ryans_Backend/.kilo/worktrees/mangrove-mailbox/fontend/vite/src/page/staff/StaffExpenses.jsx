import { useCallback, useEffect, useMemo, useState } from "react";
import { AlertTriangle, Plus, Receipt, RefreshCw, Search, X } from "lucide-react";
import API from "../../services/api";
import { useWorkspace } from "../../context/WorkspaceContext";
import {
  buildExpenseListParams,
  buildExpensePayload,
  canCreateExpense as canCreateExpenseForRole,
  getEmployeeBranchId,
  isExpenseOwnerOrSuperAdmin,
} from "./expenseForm.js";

const localDate = () => {
  const now = new Date();
  return new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
};

const emptyForm = () => ({
  category: "",
  categoryId: "",
  amount: "",
  date: localDate(),
  description: "",
  reference: "",
});

const formatMoney = (value) => {
  const amount = Number(value);
  return Number.isFinite(amount)
    ? `BDT ${amount.toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
    : "—";
};

const formatDate = (value) => {
  if (!value) return "—";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "—"
    : date.toLocaleDateString("en-BD", { year: "numeric", month: "short", day: "numeric" });
};

const statusLabel = (value) => String(value || "pending-approval")
  .replace(/-/g, " ")
  .replace(/\b\w/g, (letter) => letter.toUpperCase());

export default function StaffExpenses() {
  const { permissions, employee } = useWorkspace();
  const role = String(employee?.role || "").toLowerCase().replace(/_/g, "-");
  const isOwnerOrSuperAdmin = isExpenseOwnerOrSuperAdmin(role);
  const canCreateExpense = canCreateExpenseForRole(role, permissions);
  const assignedBranchId = getEmployeeBranchId(employee);
  const [items, setItems] = useState([]);
  const [total, setTotal] = useState(0);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [formError, setFormError] = useState("");
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(emptyForm);
  const [categories, setCategories] = useState([]);
  const [categoryFormOpen, setCategoryFormOpen] = useState(false);
  const [newCategory, setNewCategory] = useState("");

  const loadCategories = useCallback(async () => {
    try {
      const response = await API.get("/expense-categories");
      const data = response.data?.data ?? response.data;
      setCategories(Array.isArray(data) ? data : []);
    } catch {
      setCategories([]);
    }
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      await Promise.all([loadExpensesData(), loadCategories()]);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load expenses.");
    } finally {
      setLoading(false);
    }
  }, [isOwnerOrSuperAdmin, loadCategories]);

  const loadExpensesData = useCallback(async () => {
    const params = buildExpenseListParams(role);
    const response = await API.get(`/expenses?${params}`);
    const data = response.data?.data ?? response.data;
    let nextItems = Array.isArray(data?.items) ? data.items : [];
    if (isOwnerOrSuperAdmin && Number(data?.pages) > 1) {
      const remainingPages = await Promise.all(
        Array.from({ length: Number(data.pages) - 1 }, (_, index) => {
          params.set("page", String(index + 2));
          return API.get(`/expenses?${params.toString()}`);
        })
      );
      nextItems = nextItems.concat(remainingPages.flatMap((page) => {
        const pageData = page.data?.data ?? page.data;
        return Array.isArray(pageData?.items) ? pageData.items : [];
      }));
    }
    setItems(nextItems.filter((item) => item && typeof item === "object"));
    setTotal(Number.isFinite(Number(data?.total)) ? Number(data.total) : nextItems.length);
  }, [isOwnerOrSuperAdmin, role]);

  useEffect(() => {
    load();
  }, [load]);

  const filteredItems = useMemo(() => {
    const search = query.trim().toLowerCase();
    if (!search) return items;
    return items.filter((item) =>
      [item.category, item.description, item.reference, item.status]
        .some((value) => value != null && String(value).toLowerCase().includes(search))
    );
  }, [items, query]);

  const submit = async (event) => {
    event.preventDefault();
    if (!canCreateExpense) return;
    if (employee?.role === "branch-manager" && !assignedBranchId) return;
    setSaving(true);
    setFormError("");
    try {
      await API.post("/expenses", buildExpensePayload(form, assignedBranchId));
      setForm(emptyForm());
      setFormOpen(false);
      await load();
    } catch (err) {
      setFormError(err.response?.data?.message || err.message || "Unable to create expense.");
    } finally {
      setSaving(false);
    }
  };

  const decideExpense = async (expenseId, decision) => {
    const reason = decision === "reject"
      ? window.prompt("Reason for rejecting this expense (optional):")
      : undefined;
    if (decision === "reject" && reason === null) return;
    setSaving(true);
    setError("");
    try {
      await API.post(`/expenses/${expenseId}/${decision}`, decision === "reject" ? { reason } : {});
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || `Unable to ${decision} expense.`);
    } finally {
      setSaving(false);
    }
  };

  const createCategory = async (event) => {
    event.preventDefault();
    if (!newCategory.trim()) return;
    setSaving(true);
    try {
      await API.post("/expense-categories", { name: newCategory.trim() });
      setNewCategory("");
      setCategoryFormOpen(false);
      await loadCategories();
    } catch (err) {
      setFormError(err.response?.data?.message || err.message || "Unable to create category.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-emerald-700">
            <Receipt className="h-5 w-5" aria-hidden="true" />
            <span className="text-sm font-semibold">Finance operations</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Expenses</h1>
          <p className="mt-1 text-sm text-slate-600">
            {total.toLocaleString("en-BD")} expense{total === 1 ? "" : "s"} in your accessible scope.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </button>
          {canCreateExpense && (
            <button
              type="button"
              onClick={() => { setFormError(""); setFormOpen((open) => !open); }}
              className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700"
            >
              {formOpen ? <X className="h-4 w-4" aria-hidden="true" /> : <Plus className="h-4 w-4" aria-hidden="true" />}
              {formOpen ? "Close form" : "New expense"}
            </button>
          )}
        </div>
      </header>

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">Unable to load expenses</p>
            <p className="mt-1">{error}</p>
          </div>
        </div>
      )}

      {formOpen && canCreateExpense && (
        <form onSubmit={submit} className="rounded-xl border border-emerald-200 bg-white p-5 shadow-sm">
          <div className="mb-4">
            <h2 className="text-lg font-semibold text-slate-900">Record an expense</h2>
            <p className="mt-1 text-sm text-slate-600">The expense will be recorded in your assigned region and submitted for approval.</p>
            {!assignedBranchId && employee?.role === "branch-manager" && (
              <p className="mt-2 text-sm text-amber-700">
                No branch is linked to your profile or active assignment. Ask an administrator to assign your branch before recording expenses.
              </p>
            )}
          </div>
          {formError && <p role="alert" className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{formError}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700">
              Category
              <select
                required
                value={form.categoryId || form.category || ""}
                onChange={(event) => {
                  const val = event.target.value;
                  if (val === "__add__") {
                    setFormOpen(false);
                    setCategoryFormOpen(true);
                    return;
                  }
                  const cat = categories.find((c) => String(c._id) === val);
                  setForm((current) => ({ ...current, categoryId: val, category: cat ? cat.name : val }));
                }}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-normal focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
              >
                <option value="">Select a category</option>
                {categories.map((cat) => (
                  <option key={String(cat._id)} value={String(cat._id)}>{cat.name}</option>
                ))}
                {!isOwnerOrSuperAdmin && categories.length === 0 && (
                  <option value="" disabled>No categories available</option>
                )}
                {isOwnerOrSuperAdmin && (
                  <option value="__add__">+ Add category…</option>
                )}
              </select>
            </label>
            <label className="text-sm font-medium text-slate-700">
              Amount (BDT)
              <input
                required
                min="0.01"
                step="0.01"
                type="number"
                value={form.amount}
                onChange={(event) => setForm((current) => ({ ...current, amount: event.target.value }))}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-normal focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                placeholder="0.00"
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Expense date
              <input
                required
                type="date"
                value={form.date}
                onChange={(event) => setForm((current) => ({ ...current, date: event.target.value }))}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-normal focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
              />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Reference (optional)
              <input
                maxLength={120}
                value={form.reference}
                onChange={(event) => setForm((current) => ({ ...current, reference: event.target.value }))}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-normal focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                placeholder="Invoice or receipt number"
              />
            </label>
            <label className="text-sm font-medium text-slate-700 sm:col-span-2">
              Description (optional)
              <textarea
                rows={3}
                maxLength={500}
                value={form.description}
                onChange={(event) => setForm((current) => ({ ...current, description: event.target.value }))}
                className="mt-1 block w-full resize-y rounded-lg border border-slate-300 px-3 py-2 font-normal focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                placeholder="Add a short explanation"
              />
            </label>
          </div>
          <div className="mt-5 flex justify-end">
            <button
              type="submit"
              disabled={saving || (employee?.role === "branch-manager" && !assignedBranchId)}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving ? "Saving…" : "Submit for approval"}
            </button>
          </div>
        </form>
      )}

      {isOwnerOrSuperAdmin && categoryFormOpen && (
        <form onSubmit={createCategory} className="rounded-xl border border-emerald-200 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold text-slate-900 mb-4">Add expense category</h2>
          {formError && <p role="alert" className="mb-4 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{formError}</p>}
          <div className="grid gap-4 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700">
              Category name
              <input
                required
                maxLength={100}
                value={newCategory}
                onChange={(event) => setNewCategory(event.target.value)}
                className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 font-normal focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
                placeholder="e.g. Utilities"
              />
            </label>
          </div>
          <div className="mt-5 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setCategoryFormOpen(false)}
              className="px-4 py-2.5 rounded-lg text-sm text-slate-600 hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving || !newCategory.trim()}
              className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60"
            >
              {saving ? "Creating…" : "Create category"}
            </button>
          </div>
        </form>
      )}

      {!error && (
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative w-full sm:max-w-sm">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search category, description, reference…"
              className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-9 pr-3 text-sm shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
              aria-label="Search expenses"
            />
          </div>
        </div>
      )}

      {loading && (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600 shadow-sm">
          <RefreshCw className="mx-auto mb-3 h-6 w-6 animate-spin text-emerald-600" aria-hidden="true" />
          Loading expenses…
        </div>
      )}

      {!loading && !error && filteredItems.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white px-6 py-12 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
            <Receipt className="h-6 w-6" aria-hidden="true" />
          </div>
          <h2 className="text-lg font-semibold text-slate-900">
            {query ? "No matching expenses" : "No expenses in your assigned scope"}
          </h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
            {query
              ? "Try a different search term."
              : isOwnerOrSuperAdmin
                ? "There are no expenses in your company scope."
                : "No expense records have been entered for this location yet. Existing records outside your scope are not shown."}
          </p>
          {!query && canCreateExpense && !formOpen && (
            <button
              type="button"
              onClick={() => setFormOpen(true)}
              className="mt-5 inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700"
            >
              <Plus className="h-4 w-4" aria-hidden="true" />
              Record first expense
            </button>
          )}
        </div>
      )}

      {!loading && !error && filteredItems.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-600">
                <tr>
                  <th className="px-4 py-3 font-semibold">Date</th>
                  <th className="px-4 py-3 font-semibold">Category</th>
                  <th className="px-4 py-3 text-right font-semibold">Amount</th>
                  {isOwnerOrSuperAdmin ? (
                    <>
                      <th className="px-4 py-3 font-semibold">Requested By</th>
                      <th className="px-4 py-3 text-right font-semibold">Actions</th>
                    </>
                  ) : (
                    <>
                      <th className="px-4 py-3 font-semibold">Description</th>
                      <th className="px-4 py-3 font-semibold">Status</th>
                      <th className="px-4 py-3 font-semibold">Reference</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredItems.map((item) => (
                  <tr key={String(item._id)} className="hover:bg-slate-50">
                    <td className="whitespace-nowrap px-4 py-3 text-slate-600">{formatDate(item.date)}</td>
                    <td className="px-4 py-3 font-medium text-slate-900">{item.category || "—"}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right font-semibold tabular-nums text-slate-900">{formatMoney(item.amount)}</td>
                    {isOwnerOrSuperAdmin ? (
                      <>
                        <td className="px-4 py-3 text-slate-600">
                          {item.authorizedBy?.name || item.authorizedByName || "—"}
                        </td>
                        <td className="px-4 py-3">
                          {item.status === "pending-approval" ? (
                            <div className="flex justify-end gap-2">
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => decideExpense(item._id, "approve")}
                                className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                              >
                                Approve
                              </button>
                              <button
                                type="button"
                                disabled={saving}
                                onClick={() => decideExpense(item._id, "reject")}
                                className="rounded-lg border border-rose-200 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
                              >
                                Reject
                              </button>
                            </div>
                          ) : (
                            <span className="text-xs font-medium text-slate-600">{statusLabel(item.status)}</span>
                          )}
                        </td>
                      </>
                    ) : (
                      <>
                        <td className="max-w-xs px-4 py-3 text-slate-600">{item.description || "—"}</td>
                        <td className="px-4 py-3">
                          <span className="inline-flex rounded-full bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800">
                            {statusLabel(item.status)}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">{item.reference || "—"}</td>
                      </>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </main>
  );
}
