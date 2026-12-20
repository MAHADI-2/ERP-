import { useCallback, useEffect, useState } from "react";
import { BookOpenCheck, RefreshCw } from "lucide-react";
import API from "../../services/api";

const money = (value, currency) => `${currency || "BDT"} ${Number(value || 0).toLocaleString("en-BD", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export default function JournalEntries() {
  const [status, setStatus] = useState("");
  const [sourceType, setSourceType] = useState("");
  const [entries, setEntries] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ limit: "50" });
      if (status) params.set("status", status);
      if (sourceType) params.set("sourceType", sourceType);
      const response = await API.get(`/journal-entries?${params}`);
      setEntries(response.data?.data?.items || []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to load journal entries.");
    } finally {
      setLoading(false);
    }
  }, [status, sourceType]);

  useEffect(() => { load(); }, [load]);

  return (
    <div className="mx-auto max-w-7xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><BookOpenCheck className="h-6 w-6 text-emerald-600" />Journal Entries</h1><p className="mt-1 text-sm text-slate-500">Review posted double-entry journals and their source events.</p></div>
        <button type="button" onClick={load} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm text-slate-700"><RefreshCw className="h-4 w-4" />Refresh</button>
      </header>
      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      <div className="flex flex-wrap gap-2">
        <select value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"><option value="">All statuses</option>{["draft", "pending-approval", "approved", "posted", "reversed", "cancelled"].map((item) => <option key={item}>{item}</option>)}</select>
        <select value={sourceType} onChange={(e) => setSourceType(e.target.value)} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"><option value="">All source events</option>{["Order", "GoodsReceivedNote", "Payroll"].map((item) => <option key={item}>{item}</option>)}</select>
      </div>
      {loading ? <p className="rounded-xl border border-slate-200 bg-white p-6 text-sm text-slate-500">Loading journal entries…</p> : entries.length ? (
        <div className="space-y-4">
          {entries.map((entry) => (
            <article key={entry._id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
              <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 p-4">
                <div><h2 className="font-semibold text-slate-900">{entry.entryNumber}</h2><p className="mt-1 text-sm text-slate-500">{entry.description}</p><p className="mt-1 text-xs text-slate-400">{new Date(entry.entryDate).toLocaleDateString()} · {entry.sourceType || "Manual"}{entry.sourceEvent ? ` / ${entry.sourceEvent}` : ""}{entry.sourceId ? ` · ${entry.sourceId}` : ""}</p></div>
                <div className="text-right"><span className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-semibold capitalize text-emerald-700">{entry.status}</span><p className="mt-2 text-xs text-slate-500">Dr {money(entry.totalDebit, entry.currency)} · Cr {money(entry.totalCredit, entry.currency)}</p></div>
              </header>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-4 py-2">Account</th><th className="px-4 py-2">Description</th><th className="px-4 py-2 text-right">Debit</th><th className="px-4 py-2 text-right">Credit</th></tr></thead>
                  <tbody className="divide-y divide-slate-100">{(entry.lines || []).map((line, index) => <tr key={`${entry._id}-${index}`}><td className="px-4 py-2 font-medium text-slate-800">{line.account?.code} · {line.account?.name}</td><td className="px-4 py-2 text-slate-500">{line.description || "—"}</td><td className="px-4 py-2 text-right tabular-nums">{line.debit ? money(line.debit, entry.currency) : "—"}</td><td className="px-4 py-2 text-right tabular-nums">{line.credit ? money(line.credit, entry.currency) : "—"}</td></tr>)}</tbody>
                </table>
              </div>
            </article>
          ))}
        </div>
      ) : <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">No journal entries match these filters.</div>}
    </div>
  );
}
