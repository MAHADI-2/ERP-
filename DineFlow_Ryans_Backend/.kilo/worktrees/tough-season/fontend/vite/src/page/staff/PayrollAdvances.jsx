import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, Banknote, Check, Clock3, Plus, RefreshCw, X } from "lucide-react";
import API from "../../services/api";
import { useWorkspace } from "../../context/WorkspaceContext";

const money = (value, currency = "BDT") =>
  `${currency} ${Number(value || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const dateLabel = (value) => value
  ? new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
  : "—";

const statusLabel = (status) => String(status || "")
  .replace(/-/g, " ")
  .replace(/\b\w/g, (letter) => letter.toUpperCase());

const statusStyle = {
  "pending-manager": "bg-amber-50 text-amber-800",
  "pending-admin": "bg-blue-50 text-blue-800",
  "pending-accountant": "bg-violet-50 text-violet-800",
  paid: "bg-emerald-50 text-emerald-800",
  rejected: "bg-rose-50 text-rose-800",
};

const fetchAdvanceRequests = async (canViewReport) => {
  const [teamResponse, reportsResponse] = await Promise.all([
    canViewReport
      ? API.get("/payroll-advances")
      : Promise.resolve({ data: { data: [] } }),
    API.get("/payroll-advances/direct-reports"),
  ]);
  const team = Array.isArray(teamResponse.data?.data) ? teamResponse.data.data : [];
  const directReports = Array.isArray(reportsResponse.data?.data) ? reportsResponse.data.data : [];
  return {
    records: team.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)),
    directReports,
  };
};

export default function PayrollAdvances() {
  const { employee } = useWorkspace();
  const roles = new Set([employee?.role, ...(employee?.roles || [])]
    .filter(Boolean)
    .map((role) => String(role).toLowerCase().replace(/_/g, "-")));
  const isAdmin = roles.has("admin");
  const isAccountant = roles.has("accountant");
  const isFinanceViewer = ["admin", "business-owner", "accountant"].some((role) => roles.has(role));
  const [items, setItems] = useState([]);
  const [directReports, setDirectReports] = useState([]);
  const [employeeId, setEmployeeId] = useState("");
  const [amount, setAmount] = useState("");
  const [reason, setReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const result = await fetchAdvanceRequests(isFinanceViewer);
      setItems(result.records);
      setDirectReports(result.directReports);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to load salary advances.");
    } finally {
      setLoading(false);
    }
  }, [isFinanceViewer]);

  useEffect(() => {
    let active = true;
    fetchAdvanceRequests(isFinanceViewer)
      .then((result) => {
        if (active) {
          setItems(result.records);
          setDirectReports(result.directReports);
        }
      })
      .catch((requestError) => {
        if (active) setError(requestError.response?.data?.message || requestError.message || "Unable to load salary advances.");
      })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [isFinanceViewer]);

  const submitRequest = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setNotice("");
    try {
      await API.post("/payroll-advances", { employeeId, amount: Number(amount), reason });
      setEmployeeId("");
      setAmount("");
      setReason("");
      setNotice("The employee's request has been submitted to the admin.");
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to submit the request.");
    } finally {
      setSaving(false);
    }
  };

  const forwardRequest = async (item) => {
    const comment = window.prompt("Optional note for the administrator: ");
    if (comment === null) return;
    setSaving(true);
    setError("");
    try {
      await API.patch(`/payroll-advances/${item._id}/forward`, { comment });
      setNotice("Request forwarded to the administrator.");
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to forward the request.");
    } finally {
      setSaving(false);
    }
  };

  const reviewRequest = async (item, decision) => {
    const comment = decision === "reject"
      ? window.prompt("Reason for rejecting this salary advance:")
      : window.prompt("Optional approval note:");
    if (comment === null) return;
    if (decision === "reject" && !comment.trim()) {
      setError("A rejection reason is required.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      await API.patch(`/payroll-advances/${item._id}/review`, { decision, comment });
      setNotice(decision === "approve" ? "Salary advance approved for accounting." : "Salary advance request rejected.");
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to review the request.");
    } finally {
      setSaving(false);
    }
  };

  const payRequest = async (item) => {
    const paymentReference = window.prompt("Payment reference (optional):");
    if (paymentReference === null) return;
    setSaving(true);
    setError("");
    try {
      await API.patch(`/payroll-advances/${item._id}/pay`, { paymentReference });
      setNotice("Payment recorded. The advance will be recovered from payroll.");
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to record the payment.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <main className="mx-auto w-full max-w-7xl space-y-5 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <div className="mb-2 flex items-center gap-2 text-emerald-700">
            <Banknote className="h-5 w-5" aria-hidden="true" />
            <span className="text-sm font-semibold">Human resources</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Salary advances</h1>
          <p className="mt-1 text-sm text-slate-600">
            Track approvals, payments, and payroll recovery for salary advances.
          </p>
        </div>
        <button type="button" onClick={load} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:opacity-60">
          <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
          Refresh
        </button>
      </header>

      {error && <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800"><AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" /><p>{error}</p></div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}

      {directReports.length > 0 ? (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="font-bold text-slate-900">Submit an employee advance request</h2>
          <p className="mt-1 text-sm text-slate-600">The employee explains their situation to you. Submit the request to the admin on their behalf; approved requests go to accounting.</p>
          <form onSubmit={submitRequest} className="mt-4 grid gap-4 md:grid-cols-[minmax(14rem,0.6fr)_minmax(10rem,0.4fr)_1fr_auto] md:items-end">
            <label className="text-sm font-medium text-slate-700">
              Employee
              <select required value={employeeId} onChange={(event) => setEmployeeId(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm">
                <option value="">Select a direct report</option>
                {directReports.map((report) => <option key={report._id} value={report._id}>{report.name}{report.employeeId ? ` (${report.employeeId})` : ""}</option>)}
              </select>
            </label>
            <label className="text-sm font-medium text-slate-700">
              Amount
              <input type="number" min="0.01" step="0.01" required value={amount} onChange={(event) => setAmount(event.target.value)} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <label className="text-sm font-medium text-slate-700">
              Employee's reason
              <textarea required maxLength={2000} rows={2} value={reason} onChange={(event) => setReason(event.target.value)} className="mt-1 block w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            </label>
            <button type="submit" disabled={saving} className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60">
              <Plus className="h-4 w-4" aria-hidden="true" /> Submit to admin
            </button>
          </form>
        </section>
      ) : (
        <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
          Employees should tell their direct manager about the situation. Only a manager can submit the advance request to the admin.
        </p>
      )}

      {!isFinanceViewer && directReports.length === 0 && !loading && <p className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">
        Salary advance details are not shown to employees. Please check your payslip for salary information.
      </p>}

      {isFinanceViewer && <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="font-bold text-slate-900">{isFinanceViewer ? "Company requests" : "Your requests and team reviews"}</h2>
          <span className="text-sm text-slate-500">{items.length} request{items.length === 1 ? "" : "s"}</span>
        </div>
        {loading && <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">Loading salary advances…</p>}
        {!loading && items.length === 0 && <p className="rounded-xl border border-slate-200 bg-white p-6 text-center text-sm text-slate-500">No salary advance requests to show.</p>}
        {!loading && items.map((item) => {
          const isManager = String(item.manager?._id || item.manager) === String(employee?.id || employee?._id);
          return (
            <article key={item._id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-semibold text-slate-900">{item.employee?.name || "Employee"} · {money(item.amount, item.currency)}</p>
                  <p className="mt-1 text-xs text-slate-500">Requested {dateLabel(item.createdAt)} · Recovery starts {item.recoveryPeriod || "after payment"}</p>
                </div>
                <span className={`rounded-full px-3 py-1 text-xs font-semibold ${statusStyle[item.status] || "bg-slate-100 text-slate-700"}`}>{statusLabel(item.status)}</span>
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm text-slate-700">{item.reason}</p>
              {item.managerComment && <p className="mt-2 text-sm text-slate-600"><span className="font-semibold">Manager note:</span> {item.managerComment}</p>}
              {item.adminComment && <p className="mt-2 text-sm text-slate-600"><span className="font-semibold">Admin note:</span> {item.adminComment}</p>}
              {item.rejectionReason && <p className="mt-2 text-sm text-rose-700"><span className="font-semibold">Rejection reason:</span> {item.rejectionReason}</p>}
              {item.status === "paid" && <div className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-xs text-slate-500">
                <span>Paid {dateLabel(item.paidAt)}</span>
                <span>Recovered {money(item.repaidAmount, item.currency)} of {money(item.paidAmount, item.currency)}</span>
                {item.paymentReference && <span>Reference: {item.paymentReference}</span>}
              </div>}
              <div className="mt-4 flex flex-wrap items-center gap-2">
                {isManager && item.status === "pending-manager" && <button type="button" disabled={saving} onClick={() => forwardRequest(item)} className="inline-flex items-center gap-2 rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"><Check className="h-4 w-4" /> Forward to admin</button>}
                {isAdmin && item.status === "pending-admin" && <>
                  <button type="button" disabled={saving} onClick={() => reviewRequest(item, "approve")} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"><Check className="h-4 w-4" /> Approve</button>
                  <button type="button" disabled={saving} onClick={() => reviewRequest(item, "reject")} className="inline-flex items-center gap-2 rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-60"><X className="h-4 w-4" /> Reject</button>
                </>}
                {isAccountant && item.status === "pending-accountant" && <button type="button" disabled={saving} onClick={() => payRequest(item)} className="inline-flex items-center gap-2 rounded-lg bg-violet-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"><Banknote className="h-4 w-4" /> Record payment</button>}
                {item.status === "paid" && Number(item.repaidAmount || 0) < Number(item.paidAmount || 0) && <span className="inline-flex items-center gap-1 text-xs text-amber-700"><Clock3 className="h-4 w-4" /> Balance carries forward to later payrolls</span>}
              </div>
            </article>
          );
        })}
      </section>}
    </main>
  );
}
