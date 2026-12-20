import { useCallback, useEffect, useState } from "react";
import { Clock3, LogIn, LogOut, RefreshCw } from "lucide-react";
import API from "../../services/api";

const todayUtc = () => new Date().toISOString().slice(0, 10);
const clock = (value) => value ? new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—";

export default function Attendance() {
  const [records, setRecords] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await API.get("/attendance/mine?limit=31");
      const data = response.data?.data;
      setRecords(Array.isArray(data?.items) ? data.items : []);
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to load attendance.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const today = records.find((item) => item.workDate === todayUtc());
  const punch = async (action) => {
    setSaving(true);
    setError("");
    try {
      await API.post(`/attendance/check-${action}`, {});
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || `Unable to check ${action}.`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Attendance</h1>
          <p className="mt-1 text-sm text-slate-500">Record your daily check-in and check-out.</p>
        </div>
        <button type="button" onClick={load} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="rounded-xl bg-emerald-50 p-3 text-emerald-700"><Clock3 className="h-5 w-5" /></div>
            <div>
              <p className="font-semibold text-slate-900">Today · {todayUtc()}</p>
              <p className="text-sm text-slate-500">
                {today ? `Checked in at ${clock(today.checkInAt)} · Checked out at ${clock(today.checkOutAt)}` : "No attendance recorded yet"}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={saving || Boolean(today) || loading} onClick={() => punch("in")} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
              <LogIn className="h-4 w-4" /> Check in
            </button>
            <button type="button" disabled={saving || !today || Boolean(today?.checkOutAt) || loading} onClick={() => punch("out")} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-700 disabled:cursor-not-allowed disabled:opacity-50">
              <LogOut className="h-4 w-4" /> Check out
            </button>
          </div>
        </div>
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4 font-semibold text-slate-900">Recent attendance</div>
        {loading ? <p className="p-6 text-sm text-slate-500">Loading attendance…</p> : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                <tr><th className="px-5 py-3">Work date (UTC)</th><th className="px-5 py-3">Check-in</th><th className="px-5 py-3">Check-out</th><th className="px-5 py-3">Notes</th></tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {records.map((item) => (
                  <tr key={item._id}>
                    <td className="px-5 py-3 font-medium text-slate-800">{item.workDate}</td>
                    <td className="px-5 py-3 text-slate-600">{clock(item.checkInAt)}</td>
                    <td className="px-5 py-3 text-slate-600">{clock(item.checkOutAt)}</td>
                    <td className="px-5 py-3 text-slate-500">{item.checkInNote || item.checkOutNote || "—"}</td>
                  </tr>
                ))}
                {!records.length && <tr><td colSpan={4} className="px-5 py-8 text-center text-slate-500">No attendance records yet.</td></tr>}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
