import { useCallback, useEffect, useState } from "react";
import { RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import API from "../../services/api";

const METRICS = [
  ["assigned", "Assigned"],
  ["submitted", "Submitted"],
  ["approved", "Approved"],
  ["returned", "Returned"],
  ["overdue", "Overdue"],
  ["ordersPicked", "Orders picked"],
  ["ordersPacked", "Orders packed"],
  ["grns", "Goods received"],
  ["shipments", "Shipments"],
];
const statusLabel = (value) => String(value || "").replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const dateLabel = (value) => value ? new Date(value).toLocaleString() : "—";

export default function WorkOverview() {
  const [data, setData] = useState({ branches: [], employees: [], range: {} });
  const [filters, setFilters] = useState({ branch: "", employee: "", from: "", to: "" });
  const [periodMode, setPeriodMode] = useState("month");
  const [yearFilter, setYearFilter] = useState(() => String(new Date().getFullYear()));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = Object.fromEntries(Object.entries(filters).filter(([, value]) => value));
      const response = await API.get("/staff/work-overview", { params });
      setData(response.data?.data || response.data);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to load Work & Team Overview.");
    } finally {
      setLoading(false);
    }
  }, [filters]);

  useEffect(() => { load(); }, [load]);

  const updateFilter = (key) => (event) => setFilters((current) => ({ ...current, [key]: event.target.value }));
  const employees = Array.isArray(data?.employees) ? data.employees : [];
  const branches = Array.isArray(data?.branches) ? data.branches : [];

  return (
    <main className="mx-auto max-w-7xl space-y-5 px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Work &amp; Team Overview</h1>
          <p className="mt-1 text-sm text-slate-500">Read-only task results, attendance, on-time performance, and assignment/review chains.</p>
        </div>
        <button type="button" onClick={load} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"><RefreshCw className="h-4 w-4" /> Refresh</button>
      </header>

      <section className="flex flex-wrap items-end gap-3 rounded-xl border border-slate-200 bg-white p-4">
        <label className="text-xs font-semibold text-slate-600">Period
          <select value={periodMode} onChange={(event) => setPeriodMode(event.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="month">Monthly</option>
            <option value="year">Yearly</option>
          </select>
        </label>
        {periodMode === "year" && <label className="text-xs font-semibold text-slate-600">Year
          <input type="number" min="2000" max="2100" value={yearFilter} onChange={(event) => {
            const year = event.target.value;
            setYearFilter(year);
            if (/^\d{4}$/.test(year)) setFilters((current) => ({ ...current, from: `${year}-01-01`, to: `${year}-12-31` }));
          }} className="mt-1 block w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </label>}
        <label className="text-xs font-semibold text-slate-600">Branch
          <select value={filters.branch} onChange={(event) => setFilters((current) => ({ ...current, branch: event.target.value, employee: "" }))} className="mt-1 block min-w-44 rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">All branches</option>{branches.map((branch) => <option key={branch._id} value={branch._id}>{branch.name}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">Employee
          <select value={filters.employee} onChange={updateFilter("employee")} className="mt-1 block min-w-44 rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">All employees</option>{employees.map(({ employee }) => <option key={employee._id} value={employee._id}>{employee.name}</option>)}
          </select>
        </label>
        <label className="text-xs font-semibold text-slate-600">From
          <input type="date" value={filters.from} onChange={updateFilter("from")} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </label>
        <label className="text-xs font-semibold text-slate-600">To
          <input type="date" value={filters.to} onChange={updateFilter("to")} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </label>
        <button type="button" onClick={() => setFilters({ branch: "", employee: "", from: "", to: "" })} className="rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700">Clear filters</button>
      </section>

      {data?.range?.from && <p className="text-xs text-slate-500">Showing {data.range.from} through {data.range.to} (defaults to the current month).</p>}
      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-700">{error}</div>}
      {loading ? <div className="rounded-xl bg-white p-12 text-center text-slate-500"><RefreshCw className="mx-auto mb-2 h-6 w-6 animate-spin" />Loading team records…</div> : null}
      {!loading && !error && !employees.length && <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500">No employees or records match this scope.</div>}

      {!loading && employees.map(({ employee, metrics = {}, records = {}, tasks = [], attendance = [], leaveRequests = [], payroll = [], onTimeRatePct, onTimeTaskCount }) => (
        <article key={employee._id} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <header className="flex flex-wrap items-start justify-between gap-3">
            <div><h2 className="text-lg font-bold text-slate-900">{employee.name}</h2><p className="text-sm text-slate-500">{statusLabel(employee.role)} · {employee.employeeId || "No employee ID"}</p></div>
            <div className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
              <span className="font-semibold">On-time rate:</span> {onTimeRatePct === null ? "—" : `${onTimeRatePct}%`} <span className="text-xs">({onTimeTaskCount} due tasks)</span>
            </div>
          </header>

          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {METRICS.map(([key, title]) => {
              const links = records[key] || [];
              return <details key={key} className="rounded-lg border border-slate-200 px-3 py-2">
                <summary className="cursor-pointer text-sm font-medium text-slate-700">{title}: <strong className="text-slate-900">{metrics[key] || 0}</strong></summary>
                <ul className="mt-2 space-y-1 border-t border-slate-100 pt-2 text-xs">
                  {links.map((record) => <li key={`${key}-${record.id}`}><Link to={record.href} className="text-emerald-700 hover:underline">{record.label}</Link></li>)}
                  {!links.length && <li className="text-slate-500">No matching records in this period.</li>}
                </ul>
              </details>;
            })}
          </div>

          <section>
            <h3 className="mb-2 font-semibold text-slate-800">Attendance</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs"><thead><tr className="border-b text-slate-500"><th className="py-2">Date</th><th>Status</th><th>Check-in</th><th>Check-out / reason</th><th>Record</th></tr></thead>
                <tbody>{attendance.map((item) => <tr key={item._id} className="border-b border-slate-100"><td className="py-2">{item.workDate}</td><td>{statusLabel(item.status)}</td><td>{dateLabel(item.checkInAt)}{item.lateMinutes > 0 ? ` · ${item.lateMinutes}m late` : ""}</td><td>{dateLabel(item.checkOutAt)}{item.checkOutNote ? ` · ${item.checkOutNote}` : item.absenceReason ? ` · ${item.absenceReason}` : ""}</td><td><Link to={`/staff/attendance?employee=${employee._id}&fromDate=${item.workDate}&toDate=${item.workDate}`} className="text-emerald-700 hover:underline">Open</Link></td></tr>)}
                  {!attendance.length && <tr><td colSpan={5} className="py-4 text-slate-500">No attendance records in this period.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h3 className="mb-2 font-semibold text-slate-800">Leave decision history</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs"><thead><tr className="border-b text-slate-500"><th className="py-2">Period</th><th>Type</th><th>Reason</th><th>Status</th><th>Reviewer</th><th>Decision time</th></tr></thead>
                <tbody>{leaveRequests.map((item) => <tr key={item._id} className="border-b border-slate-100"><td className="py-2">{item.fromDate} – {item.toDate}</td><td>{statusLabel(item.leaveType)} · {item.days} day(s)</td><td>{item.reason}</td><td>{statusLabel(item.status)}</td><td>{item.reviewedBy?.name || "—"}{item.reviewComment ? ` · ${item.reviewComment}` : ""}</td><td>{dateLabel(item.reviewedAt)}</td></tr>)}
                  {!leaveRequests.length && <tr><td colSpan={6} className="py-4 text-slate-500">No leave requests in this period.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h3 className="mb-2 font-semibold text-slate-800">Salary / paid history</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs"><thead><tr className="border-b text-slate-500"><th className="py-2">Period</th><th>Monthly salary</th><th>Late / Absent / Leave deduction</th><th>Net payable</th><th>Paid amount</th><th>Paid on</th><th>Status</th></tr></thead>
                <tbody>{payroll.map((item) => <tr key={item._id} className="border-b border-slate-100"><td className="py-2">{item.period}</td><td>{Number(item.basicSalary || 0).toLocaleString()} {item.currency || "BDT"}</td><td>{Number(item.lateDeductionAmount || 0).toLocaleString()} / {Number(item.absentDeduction || 0).toLocaleString()} / {Number(item.leaveDeductionAmount || 0).toLocaleString()}</td><td>{Number(item.netSalary || 0).toLocaleString()} {item.currency || "BDT"}</td><td>{Number(item.paidAmount ?? (item.status === "paid" ? item.netSalary : 0)).toLocaleString()} {item.currency || "BDT"}</td><td>{item.paidAt ? new Date(item.paidAt).toLocaleDateString() : "—"}</td><td>{statusLabel(item.status)}</td></tr>)}
                  {!payroll.length && <tr><td colSpan={7} className="py-4 text-slate-500">No payroll records in this period.</td></tr>}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h3 className="mb-2 font-semibold text-slate-800">Tasks, results &amp; work chain</h3>
            <div className="space-y-3">{tasks.map((task) => <div key={task._id} className="rounded-xl border border-slate-200 p-4">
              <div className="flex flex-wrap items-center justify-between gap-2"><Link to={task.href} className="font-semibold text-emerald-700 hover:underline">{task.taskNumber} · {task.title}</Link><span className="text-xs font-semibold text-slate-600">{statusLabel(task.status)}</span></div>
              <p className="mt-1 text-xs text-slate-500">Assigned {dateLabel(task.createdAt)} · Submitted {dateLabel(task.submittedAt)} · Due {dateLabel(task.dueDate)}</p>
              {task.result && <pre className="mt-2 overflow-auto rounded-lg bg-slate-50 p-3 text-xs text-slate-700">{JSON.stringify(task.result, null, 2)}</pre>}
              <ol className="mt-3 flex flex-wrap gap-2">{task.workChain.map((step, index) => <li key={step.id} className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-700">
                <Link to={step.href} className="font-semibold text-emerald-700 hover:underline">{step.taskNumber}</Link> · {step.assignedBy || "Unknown assigner"} → {step.assignedTo || "Unassigned"} · {statusLabel(step.status)}<br />{dateLabel(step.assignedAt)}{step.submittedAt ? ` · submitted ${dateLabel(step.submittedAt)}` : ""}{step.reviewedAt ? ` · reviewed ${dateLabel(step.reviewedAt)}` : ""}
                {index < task.workChain.length - 1 ? <span className="sr-only"> followed by </span> : null}
              </li>)}</ol>
              {!task.workChain.length && <p className="mt-2 text-xs text-slate-500">No linked parent task is recorded.</p>}
            </div>)}
              {!tasks.length && <p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">No tasks in this period.</p>}
            </div>
          </section>
        </article>
      ))}
    </main>
  );
}
