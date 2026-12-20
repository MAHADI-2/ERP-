import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, RefreshCw, AlertTriangle, Copy } from "lucide-react";
import API from "../../services/api";
import { formatObjectLabel } from "../../utils/displayValue";

const moneyKeys = ["amount", "price", "cost", "total", "fee", "revenue", "balance", "discount", "tax", "shipping", "purchasecost"];
const dateKeys = ["at", "date", "on", "time", "expires"];
const isMoneyKey = (k) => moneyKeys.some((m) => k.toLowerCase().includes(m));
const isDateKey = (k) => dateKeys.some((m) => k.toLowerCase().includes(m));
const fmtMoney = (n) => {
  const v = Number(n);
  return Number.isFinite(v) ? "BDT " + v.toLocaleString("en-BD", { minimumFractionDigits: 2 }) : n;
};
const fmtVal = (k, v) => {
  if (v === null || v === undefined) return <span className="text-slate-400 italic">—</span>;
  if (typeof v === "object") return <span className="text-slate-700">{formatObjectLabel(v)}</span>;
  if (isMoneyKey(k)) return <span className="font-mono text-emerald-700">{fmtMoney(v)}</span>;
  if (isDateKey(k)) {
    try { return <span className="font-mono text-slate-600">{new Date(v).toLocaleString("en-BD", { dateStyle: "medium", timeStyle: "short" })}</span>; } catch { return <span className="font-mono text-slate-600">{String(v)}</span>; }
  }
  return <span className="font-mono text-slate-600">{String(v)}</span>;
};

export const ResourceDetail = ({ resource, api = resource, title, primaryKey = "_id" }) => {
  const { id } = useParams();
  const navigate = useNavigate();
  const pageTitle = title || resource || "Record";
  const [record, setRecord] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    if (!id) { setError("No record id"); setLoading(false); return; }
    setLoading(true);
    setError(null);
    try {
      const res = await API.get(`/${api}/${id}`);
      const data = res.data.data ?? res.data;
      if (mounted.current) setRecord(data);
    } catch (err) {
      if (!mounted.current) return;
      setError(err.response?.data?.message || err.message || "Unable to load record.");
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [api, id]);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => { mounted.current = false; };
  }, [load]);

  const copy = (text) => {
    navigator.clipboard.writeText(text ?? "");
  };

  if (loading) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-20 text-center">
        <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-slate-600">Loading {pageTitle}...</p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center rounded-2xl border border-rose-200 bg-rose-50 p-6">
        <AlertTriangle className="mx-auto h-8 w-8 text-rose-500 mb-3" />
        <h2 className="text-lg font-bold text-slate-900 mb-1">Unable to load</h2>
        <p className="text-sm text-rose-700 mb-4">{error}</p>
        <button onClick={() => navigate(-1)} className="px-4 py-2 bg-[#0b132b] text-white rounded-lg text-sm font-medium hover:bg-[#111827]">Go back</button>
      </div>
    );
  }
  if (!record) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center rounded-2xl border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-bold text-slate-900 mb-1">Record not found</h2>
        <button onClick={() => navigate(-1)} className="px-4 py-2 bg-[#0b132b] text-white rounded-lg text-sm font-medium hover:bg-[#111827] mt-4">Go back</button>
      </div>
    );
  }

  const keys = Object.keys(record).filter((k) => k !== "__v");
  const idVal = record[primaryKey] ?? record._id ?? record.id ?? id;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
      <div className="flex items-center justify-between mb-6">
        <Link to={`/staff/${resource}`} className="flex items-center gap-2 text-sm text-emerald-600 hover:text-emerald-700" title="Back to list">
          <ArrowLeft className="w-4 h-4" /> Back to {pageTitle}
        </Link>
        <h1 className="text-xl font-bold text-slate-900">{pageTitle}</h1>
        <div className="flex items-center gap-2">
          <button onClick={() => copy(idVal)} className="p-2 text-slate-400 hover:text-slate-900 hover:bg-slate-100 rounded-lg transition" title="Copy ID">
            <Copy className="w-4 h-4" />
          </button>
          <button onClick={load} className="p-2 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition" title="Refresh">
            <RefreshCw className="w-4 h-4" />
          </button>
        </div>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-6 py-4">
          <h2 className="text-sm font-bold text-slate-900 uppercase tracking-wider">Details</h2>
          <p className="text-xs text-slate-500">Record ID: <span className="font-mono text-slate-700">{String(idVal).slice(-8)}</span></p>
        </div>
        <div className="divide-y divide-slate-100">
          {keys.map((k) => {
            const label = k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
            return (
              <div key={k} className="px-6 py-3 flex flex-col md:flex-row md:items-center gap-4">
                <span className="md:w-1/3 text-sm font-semibold text-slate-600">{label}</span>
                <div className="md:flex-1 text-sm text-slate-700 break-words">{fmtVal(k, record[k])}</div>
              </div>
            );
          })}
        </div>
      </div>
      <p className="mt-4 text-xs text-slate-400">Field values come directly from the backend API for this record. Branch/warehouse scope enforced server-side.</p>
    </div>
  );
};

export default ResourceDetail;
