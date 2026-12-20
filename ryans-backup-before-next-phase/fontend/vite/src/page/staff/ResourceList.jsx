import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Eye, RefreshCw, AlertTriangle } from "lucide-react";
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
const fmtDate = (v) => {
  if (!v) return "—";
  const date = new Date(v);
  if (Number.isNaN(date.getTime())) return "—";
  try {
    return date.toLocaleString("en-BD", { dateStyle: "medium", timeStyle: "short" });
  } catch {
    return date.toISOString();
  }
};
const fmtVal = (k, v) => {
  if (v === null || v === undefined) return "—";
  if (typeof v === "object") return formatObjectLabel(v);
  if (isMoneyKey(k)) return fmtMoney(v);
  if (isDateKey(k) || (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T/.test(v))) return fmtDate(v);
  if (k.toLowerCase() === "action" && String(v).trim().toLowerCase() === "invalid date") return "Unknown action";
  return String(v);
};

export const ResourceList = ({ resource, title, primaryKey = "_id", subtitle }) => {
  const navigate = useNavigate();
  const [rows, setRows] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [count, setCount] = useState(0);
  const mounted = useRef(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await API.get(`/${resource}`);
      const data = res.data?.data ?? res.data;
      let arr = [];
      if (Array.isArray(data)) arr = data;
      else if (data && Array.isArray(data.items)) {
        arr = data.items;
        if (data.total !== undefined) setCount(data.total);
      } else if (data && Array.isArray(data.rows)) {
        arr = data.rows;
      } else if (data && Array.isArray(data.products)) {
        arr = data.products;
        if (data.total !== undefined) setCount(data.total);
      } else if (data && Array.isArray(data.data)) {
        arr = data.data;
        if (data.count !== undefined) setCount(data.count);
        if (data.total !== undefined) setCount(data.total);
      } else if (data && typeof data === "object") arr = [data];
      if (mounted.current) setRows(arr);
    } catch (err) {
      if (!mounted.current) return;
      const status = err.response?.status;
      setError(status === 403 ? "You don&rsquo;t have permission to view this section." : (err.response?.data?.message || err.message || "Unable to load data."));
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [resource]);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => { mounted.current = false; };
  }, [load]);

  const keys = rows.length ? Object.keys(rows[0]).filter((k) => k !== "__v") : [];
  const idKey = keys.includes(primaryKey) ? primaryKey : (keys.includes("id") ? "id" : keys[0]);

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-slate-600">Loading {title}...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center rounded-2xl border border-rose-200 bg-rose-50 p-6">
        <AlertTriangle className="mx-auto h-8 w-8 text-rose-500 mb-3" />
        <h2 className="text-lg font-bold text-slate-900 mb-1">Unable to load</h2>
        <p className="text-sm text-rose-700 mb-4">{error}</p>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="max-w-md mx-auto px-4 py-20 text-center rounded-2xl border border-slate-200 bg-white p-6">
        <PackagePlaceholder className="mx-auto h-10 w-10 text-slate-300 mb-3" />
        <h2 className="text-lg font-bold text-slate-900 mb-1">No {title.toLowerCase()} found</h2>
        <p className="text-sm text-slate-500 mb-4">{subtitle || "This section is empty. Create a record to get started."}</p>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-[1600px] px-2 sm:px-4 lg:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{title}</h1>
          {count && <p className="text-sm text-slate-500">{count} record{count !== 1 ? "s" : ""}</p>}
        </div>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
        <table className="responsive-table w-full min-w-[720px] text-sm text-left">
          <thead className="bg-slate-50 border-b border-slate-200">
            <tr>
              <th className="px-4 py-3 font-semibold text-slate-600 uppercase tracking-wider">ID</th>
              {keys.filter((k) => k !== idKey && k !== "_id" && k !== "id").map((k) => (
                <th key={k} className="px-4 py-3 font-semibold text-slate-600 uppercase tracking-wider">{k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase())}</th>
              ))}
              <th className="px-4 py-3 font-semibold text-slate-600 uppercase tracking-wider" style={{ width: "90px" }}>View</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rows.map((row) => {
              const id = row[idKey] ?? row._id;
              return (
                <tr key={String(id)} className="hover:bg-slate-25/50 transition">
                  <td className="px-4 py-3 font-mono text-xs text-slate-500 truncate max-w-[140px]">{String(id).slice(-8)}</td>
                  {keys.filter((k) => k !== idKey && k !== "_id" && k !== "id").map((k) => (
                    <td key={k} className="px-4 py-3 text-slate-700 truncate max-w-[200px]">{fmtVal(k, row[k])}</td>
                  ))}
                  <td className="px-4 py-3">
                    <button
                      onClick={() => navigate(`/staff/${resource}/${id}`)}
                      className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition" title="View details"
                      aria-label={`View ${title} ${id}`}
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {rows.length > 0 && (
        <p className="mt-4 text-xs text-slate-400">Tap &ldquo;View&rdquo; on a row to open its details. Backend scope and permissions apply to every record.</p>
      )}
    </div>
  );
};

const PackagePlaceholder = () => (
  <svg className="fill-current" viewBox="0 0 24 24"><path d="M3 3h18v2H3zM9 5l7 7-7 7V5z"/></svg>
);

export default ResourceList;
