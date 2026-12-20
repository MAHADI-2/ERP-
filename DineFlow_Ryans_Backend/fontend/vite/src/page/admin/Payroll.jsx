import { useCallback, useEffect, useState } from "react";
import { Banknote, RefreshCw } from "lucide-react";
import API from "../../services/api";
import { useWorkspace } from "../../context/WorkspaceContext";

const currentPeriod = () => new Date().toISOString().slice(0, 7);
const money = (value, currency = "BDT") => `${currency} ${Number(value || 0).toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const payrollRoles = ["admin", "business-owner", "accountant"];
const formatDate = (value) => value
  ? new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" })
  : "—";
const payrollCalculation = (payroll) => {
  const calendarDays = Number(payroll.calendarDays || 30);
  const basicSalary = Number(payroll.basicSalary || 0);
  const dailySalary = Number(payroll.dailySalary || 0) || (calendarDays > 0 ? basicSalary / calendarDays : 0);
  const leaveDays = Number(payroll.leaveDays || 0);
  const absentDays = Number(payroll.absentDays || 0);
  const lateDeductionDays = Number(payroll.lateDeductionDays || Math.floor(Number(payroll.lateDays || 0) / 3));
  const netPay = payroll.netSalary != null && Number(payroll.netSalary) >= 0
    ? Number(payroll.netSalary)
    : Math.max(0, basicSalary - ((leaveDays * dailySalary) + (absentDays * dailySalary) + (lateDeductionDays * dailySalary)));
  return {
    calendarDays,
    dailySalary,
    netPay,
    leaveDeduction: Number(payroll.leaveDeductionAmount || 0) || leaveDays * dailySalary,
    absentDeduction: Number(payroll.absentDeduction || 0) || absentDays * dailySalary,
    lateDeduction: Number(payroll.lateDeductionAmount || 0) || lateDeductionDays * dailySalary,
  };
};

export default function Payroll() {
  const { employee, permissions } = useWorkspace();
  const [period, setPeriod] = useState(currentPeriod);
  const [companies, setCompanies] = useState([]);
  const [companyId, setCompanyId] = useState("");
  const [payslips, setPayslips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [paying, setPaying] = useState("");
  const role = String(employee?.role || "").toLowerCase();
  const isPayrollAdmin = role === "admin";
  const canViewAll = permissions.includes("finance.view") && payrollRoles.includes(role);
  const canGenerate = payrollRoles.includes(role);

  useEffect(() => {
    const actorCompany = employee?.company?._id || employee?.company || "";
    if (actorCompany) {
      setCompanyId(actorCompany);
      return;
    }
    if (canViewAll) {
      API.get("/companies?limit=100")
        .then((response) => {
          const result = response.data?.data ?? response.data;
          const items = Array.isArray(result?.items) ? result.items : Array.isArray(result) ? result : [];
          setCompanies(items);
          if (items.length === 1) setCompanyId(items[0]._id);
        })
        .catch(() => setCompanies([]));
    }
  }, [canViewAll, employee?.company]);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const endpoint = canViewAll ? "/payroll" : "/payroll/mine";
      const companyQuery = canViewAll && companyId ? `&company=${encodeURIComponent(companyId)}` : "";
      const response = await API.get(`${endpoint}?period=${encodeURIComponent(period)}${companyQuery}`);
      setPayslips(Array.isArray(response.data?.data) ? response.data.data : []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to load payslips.");
    } finally {
      setLoading(false);
    }
  }, [canViewAll, companyId, period]);

  useEffect(() => { load(); }, [load]);

  const generate = async () => {
    if (!companyId && canViewAll) {
      setError("Select a company before generating payroll.");
      return;
    }
    setGenerating(true);
    setError("");
    setNotice("");
    try {
      const response = await API.post("/payroll/generate", {
        period,
        ...(companyId ? { company: companyId } : {}),
      });
      setNotice(`Payroll generated. ${response.data?.data?.generated || 0} payslip(s) processed.`);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to generate payroll.");
    } finally {
      setGenerating(false);
    }
  };

  const markPaid = async (payroll) => {
    setPaying(payroll._id);
    setError("");
    setNotice("");
    try {
      await API.patch(`/payroll/${payroll._id}/paid`, { amount: payroll.netSalary });
      setNotice(`Marked ${payroll.employee?.name || "employee"} as paid.`);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to mark payroll paid.");
    } finally {
      setPaying("");
    }
  };

  const markPeriodPaid = async () => {
    if (!companyId && canViewAll) {
      setError("Select a company before marking payroll paid.");
      return;
    }
    setPaying("period");
    setError("");
    setNotice("");
    try {
      const response = await API.post("/payroll/period-paid", {
        period,
        ...(companyId ? { company: companyId } : {}),
      });
      const result = response.data?.data || response.data;
      setNotice(`${result.paidCount || 0} payslip(s) paid. Total paid: ${money(result.paidAmount || 0)}.`);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to mark the payroll period paid.");
    } finally {
      setPaying("");
    }
  };

  const paidTotal = payslips
    .filter((payroll) => payroll.status === "paid")
    .reduce((sum, payroll) => sum + Number(payroll.paidAmount ?? payroll.netSalary ?? 0), 0);
  const payableTotal = payslips
    .reduce((sum, payroll) => sum + Number(payroll.netSalary || 0), 0);

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Payroll</h1>
          <p className="mt-1 text-sm text-slate-500">Monthly salary statements, generated from employee compensation profiles.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          {canViewAll && !employee?.company && <label className="text-xs font-semibold text-slate-500">Company
            <select value={companyId} onChange={(event) => setCompanyId(event.target.value)} className="mt-1 block min-w-48 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800">
              <option value="">Select company</option>
              {companies.map((company) => <option key={company._id} value={company._id}>{company.name}</option>)}
            </select>
          </label>}
          <label className="text-xs font-semibold text-slate-500">Payroll period
            <input type="month" value={period} onChange={(event) => setPeriod(event.target.value)} className="mt-1 block rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800" />
          </label>
          <button type="button" onClick={load} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700"><RefreshCw className="h-4 w-4" /> Refresh</button>
          {canGenerate && <button type="button" disabled={generating || loading} onClick={generate} className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"><Banknote className="h-4 w-4" />{generating ? "Generating…" : "Generate payroll"}</button>}
          {canGenerate && payslips.some((payroll) => payroll.status === "generated") && <button type="button" disabled={Boolean(paying)} onClick={markPeriodPaid} className="inline-flex h-10 items-center gap-2 rounded-xl border border-emerald-600 px-4 text-sm font-semibold text-emerald-700 disabled:opacity-50"><Banknote className="h-4 w-4" />{paying === "period" ? "Paying…" : "Paid all"}</button>}
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
      {payslips.length > 0 && <section className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold uppercase text-slate-500">Total payable</p><p className="mt-1 text-xl font-bold text-slate-900">{money(payableTotal, payslips[0]?.currency)}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold uppercase text-slate-500">Total paid</p><p className="mt-1 text-xl font-bold text-emerald-700">{money(paidTotal, payslips[0]?.currency)}</p></div>
        <div className="rounded-xl border border-slate-200 bg-white p-4"><p className="text-xs font-semibold uppercase text-slate-500">Remaining</p><p className="mt-1 text-xl font-bold text-amber-700">{money(payableTotal - paidTotal, payslips[0]?.currency)}</p></div>
      </section>}
      {payslips.length > 0 && <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-bold text-slate-900">Salary payment report</h2>
            <p className="mt-1 text-xs text-slate-500">Who was deducted, who is payable, and who has been paid.</p>
          </div>
          <p className="text-sm font-semibold text-slate-700">{payslips.length} employee(s)</p>
        </div>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full min-w-[880px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th className="px-3 py-2">Employee</th><th className="px-3 py-2">Monthly / Daily</th><th className="px-3 py-2">Leave deduction</th><th className="px-3 py-2">Late deduction</th><th className="px-3 py-2">Absent deduction</th><th className="px-3 py-2">Net payable</th><th className="px-3 py-2">Paid amount</th><th className="px-3 py-2">Paid on</th>{isPayrollAdmin && <th className="px-3 py-2">Generated on</th>}<th className="px-3 py-2">Status</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payslips.map((payroll) => {
                const calculated = payrollCalculation(payroll);
                return (
                <tr key={`report-${payroll._id}`}>
                  <td className="px-3 py-3 font-medium text-slate-800">{payroll.employee?.name || "Employee"}</td>
                  <td className="px-3 py-3"><span className="font-semibold">{money(payroll.basicSalary, payroll.currency)}</span><span className="block text-xs text-slate-500">{money(calculated.dailySalary, payroll.currency)} / day</span></td>
                  <td className="px-3 py-3 text-rose-700">{money(calculated.leaveDeduction, payroll.currency)}</td>
                  <td className="px-3 py-3 text-rose-700">{money(calculated.lateDeduction, payroll.currency)}</td>
                  <td className="px-3 py-3 text-rose-700">{money(calculated.absentDeduction, payroll.currency)}</td>
                  <td className="px-3 py-3 font-semibold">{money(calculated.netPay, payroll.currency)}</td>
                  <td className="px-3 py-3 font-semibold text-emerald-700">{money(payroll.paidAmount ?? (payroll.status === "paid" ? calculated.netPay : 0), payroll.currency)}</td>
                  <td className="px-3 py-3">{payroll.status === "paid" ? formatDate(payroll.paidAt) : "—"}</td>
                  {isPayrollAdmin && <td className="px-3 py-3">{formatDate(payroll.generatedAt || payroll.createdAt)}</td>}
                  <td className="px-3 py-3 capitalize">{payroll.status}</td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? <p className="p-6 text-sm text-slate-500">Loading payroll…</p> : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[1180px] text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr>
                  <th className="px-5 py-3">Employee</th>
                  <th className="px-5 py-3">Monthly / Daily salary</th>
                  <th className="px-5 py-3">Present / Late / Absent / Leave</th>
                  <th className="px-5 py-3">Daily earning breakdown</th>
                  <th className="px-5 py-3">Late deductions</th>
                  <th className="px-5 py-3">Payable days</th>
                  <th className="px-5 py-3">Net pay</th>
                  <th className="px-5 py-3">Status / action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payslips.map((payroll) => (
                  <tr key={payroll._id}>
                    <td className="px-5 py-3 font-medium text-slate-800">{payroll.employee?.name || "My payslip"}<span className="block text-xs text-slate-400">{payroll.employee?.employeeId || payroll.period}</span></td>
                    <td className="px-5 py-3">
                      <span className="font-semibold text-slate-900">{money(payroll.basicSalary, payroll.currency)}</span>
                      <span className="block text-xs text-slate-500">{payroll.calendarDays || 30} days · {money(payroll.dailySalary, payroll.currency)} / day</span>
                    </td>
                    <td className="px-5 py-3">{payroll.presentDays || 0} / {payroll.lateDays || 0} / {payroll.absentDays || 0} / {payroll.leaveDays || 0}</td>
                    <td className="px-5 py-3 text-xs text-slate-600">
                      <span className="block">Present earning: {money(payroll.presentEarning, payroll.currency)}</span>
                      <span className="block">Late earning: {money(payroll.lateEarning, payroll.currency)}</span>
                      <span className="block">Leave deduction: {money(payroll.leaveDeductionAmount, payroll.currency)}</span>
                      <span className="block text-rose-700">Absent deduction: {money(payroll.absentDeduction, payroll.currency)}</span>
                      {canViewAll && Number(payroll.salaryAdvanceDeductions?.length) > 0 && <span className="block font-semibold text-amber-700">Salary advance recovery: {money(payroll.salaryAdvanceDeductions.reduce((sum, item) => sum + Number(item.amount || 0), 0), payroll.currency)}</span>}
                    </td>
                    <td className="px-5 py-3">{payroll.lateDeductionDays || 0} day(s)<span className="block text-xs text-slate-400">{money(payroll.totalDeductions, payroll.currency)} total deduction</span></td>
                    <td className="px-5 py-3">{payroll.payableDays || 0} days</td>
                    <td className="px-5 py-3 font-semibold text-slate-900">{money(payroll.netSalary, payroll.currency)}</td>
                    <td className="px-5 py-3">
                      <span className={`rounded-full px-2.5 py-1 text-xs font-medium capitalize ${payroll.status === "paid" ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>{payroll.status}</span>
                      {payroll.status === "paid" && <span className="mt-1 block text-xs text-slate-500">Paid on {formatDate(payroll.paidAt)}</span>}
                      {isPayrollAdmin && <span className="mt-1 block text-xs text-slate-500">Generated {formatDate(payroll.generatedAt || payroll.createdAt)}</span>}
                      {canGenerate && payroll.status === "generated" && <button type="button" disabled={Boolean(paying)} onClick={() => markPaid(payroll)} className="mt-2 block rounded-lg border border-emerald-600 px-3 py-1.5 text-xs font-semibold text-emerald-700 disabled:opacity-50">{paying === payroll._id ? "Paying…" : "Paid"}</button>}
                    </td>
                  </tr>
                ))}
                {!payslips.length && <tr><td colSpan={8} className="px-5 py-8 text-center text-slate-500">No payslips for {period}.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
