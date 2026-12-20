import { useCallback, useEffect, useState } from "react";
import { Banknote, RefreshCw } from "lucide-react";
import API from "../../services/api";
import { useWorkspace } from "../../context/WorkspaceContext";

const currentPeriod = () => new Date().toISOString().slice(0, 7);
const money = (value, currency = "BDT") => `${currency} ${Number(value || 0).toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function Payroll() {
  const { permissions } = useWorkspace();
  const [period, setPeriod] = useState(currentPeriod);
  const [payslips, setPayslips] = useState([]);
  const [loading, setLoading] = useState(true);
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const canViewAll = permissions.includes("finance.view");
  const canGenerate = permissions.includes("finance.manage");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const endpoint = canViewAll ? "/payroll" : "/payroll/mine";
      const response = await API.get(`${endpoint}?period=${encodeURIComponent(period)}`);
      setPayslips(Array.isArray(response.data?.data) ? response.data.data : []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to load payslips.");
    } finally {
      setLoading(false);
    }
  }, [canViewAll, period]);

  useEffect(() => { load(); }, [load]);

  const generate = async () => {
    setGenerating(true);
    setError("");
    setNotice("");
    try {
      const response = await API.post("/payroll/generate", { period });
      setNotice(`Payroll generated. ${response.data?.data?.generated || 0} payslip(s) processed.`);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to generate payroll.");
    } finally {
      setGenerating(false);
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Payroll</h1>
          <p className="mt-1 text-sm text-slate-500">Monthly salary statements, generated from employee compensation profiles.</p>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <label className="text-xs font-semibold text-slate-500">Payroll period
            <input type="month" value={period} onChange={(event) => setPeriod(event.target.value)} className="mt-1 block rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800" />
          </label>
          <button type="button" onClick={load} className="inline-flex h-10 items-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700"><RefreshCw className="h-4 w-4" /> Refresh</button>
          {canGenerate && <button type="button" disabled={generating || loading} onClick={generate} className="inline-flex h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"><Banknote className="h-4 w-4" />{generating ? "Generating…" : "Generate payroll"}</button>}
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      {notice && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{notice}</div>}
      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        {loading ? <p className="p-6 text-sm text-slate-500">Loading payroll…</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="px-5 py-3">Employee</th><th className="px-5 py-3">Basic salary</th><th className="px-5 py-3">Allowances</th><th className="px-5 py-3">Deductions</th><th className="px-5 py-3">Net pay</th><th className="px-5 py-3">Status</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {payslips.map((payroll) => (
                  <tr key={payroll._id}>
                    <td className="px-5 py-3 font-medium text-slate-800">{payroll.employee?.name || "My payslip"}<span className="block text-xs text-slate-400">{payroll.employee?.employeeId || payroll.period}</span></td>
                    <td className="px-5 py-3">{money(payroll.basicSalary, payroll.currency)}</td>
                    <td className="px-5 py-3">{money((payroll.allowances || []).reduce((sum, item) => sum + Number(item.amount || 0), 0), payroll.currency)}</td>
                    <td className="px-5 py-3">{money(payroll.totalDeductions, payroll.currency)}</td>
                    <td className="px-5 py-3 font-semibold text-slate-900">{money(payroll.netSalary, payroll.currency)}</td>
                    <td className="px-5 py-3"><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-medium capitalize text-emerald-700">{payroll.status}</span></td>
                  </tr>
                ))}
                {!payslips.length && <tr><td colSpan={6} className="px-5 py-8 text-center text-slate-500">No payslips for {period}.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
