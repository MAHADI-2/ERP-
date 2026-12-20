import { useCallback, useEffect, useState } from "react";
import { AlertTriangle, BarChart3, RefreshCw } from "lucide-react";
import API from "../../services/api";
import {
  formatStaffReportValue,
  getStaffReportGroups,
  getStaffReportScopeLabel,
} from "./reportPageUtils.js";

const ranges = [
  { value: "weekly", label: "Weekly" },
  { value: "monthly", label: "Monthly" },
  { value: "yearly", label: "Yearly" },
];

const formatGeneratedAt = (value) => {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString("en-BD");
};

export default function StaffReports() {
  const [range, setRange] = useState("monthly");
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await API.get("/staff/reports", { params: { range } });
      const data = response.data?.data ?? response.data;
      setReport(data && typeof data === "object" && !Array.isArray(data) ? data : null);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load reports.");
    } finally {
      setLoading(false);
    }
  }, [range]);

  useEffect(() => {
    load();
  }, [load]);

  const groups = getStaffReportGroups(report);
  const scopeLabel = getStaffReportScopeLabel(report?.scope);

  return (
    <main className="mx-auto w-full max-w-7xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <div className="mb-2 flex items-center gap-2 text-emerald-700">
            <BarChart3 className="h-5 w-5" aria-hidden="true" />
            <span className="text-sm font-semibold">Business overview</span>
          </div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Reports</h1>
          <p className="mt-1 text-sm text-slate-600">
            Performance for {scopeLabel.toLowerCase()}.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block text-sm font-medium text-slate-700">
            Reporting period
            <select
              value={range}
              onChange={(event) => setRange(event.target.value)}
              className="mt-1 block min-w-36 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-emerald-500 focus:outline-none focus:ring-2 focus:ring-emerald-100"
            >
              {ranges.map((option) => (
                <option key={option.value} value={option.value}>{option.label}</option>
              ))}
            </select>
          </label>
          <button
            type="button"
            onClick={load}
            disabled={loading}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 shadow-sm hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} aria-hidden="true" />
            Refresh
          </button>
        </div>
      </header>

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4 text-sm text-rose-800">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden="true" />
          <div>
            <p className="font-semibold">Unable to load reports</p>
            <p className="mt-1">{error}</p>
          </div>
        </div>
      )}

      {loading && !report && (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600 shadow-sm">
          <RefreshCw className="mx-auto mb-3 h-6 w-6 animate-spin text-emerald-600" aria-hidden="true" />
          Loading report data…
        </div>
      )}

      {!loading && !error && groups.length === 0 && (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center shadow-sm">
          <BarChart3 className="mx-auto mb-3 h-8 w-8 text-slate-400" aria-hidden="true" />
          <h2 className="font-semibold text-slate-900">No report metrics available</h2>
          <p className="mt-1 text-sm text-slate-600">There is no report data for this period and location.</p>
        </div>
      )}

      {!loading && !error && groups.map((group) => (
        <section key={group.title} aria-labelledby={`report-${group.title.toLowerCase()}`}>
          <h2 id={`report-${group.title.toLowerCase()}`} className="mb-3 text-lg font-semibold text-slate-900">
            {group.title}
          </h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {group.metrics.map((metric) => (
              <article key={metric.key} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <p className="text-sm font-medium text-slate-600">{metric.label}</p>
                <p className="mt-2 break-words text-xl font-bold tabular-nums text-slate-900">
                  {formatStaffReportValue(metric.key, metric.value)}
                </p>
              </article>
            ))}
          </div>
        </section>
      ))}

      {report?.generatedAt && !error && (
        <p className="text-right text-xs text-slate-500">
          Updated {formatGeneratedAt(report.generatedAt)} · {scopeLabel}
        </p>
      )}
    </main>
  );
}
