import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, RefreshCw, AlertTriangle, Copy } from "lucide-react";
import API from "../../services/api";
import { formatObjectLabel } from "../../utils/displayValue";
import { workTypeLabel } from "../../utils/workTypes";

const moneyKeys = ["amount", "price", "cost", "total", "fee", "revenue", "balance", "discount", "tax", "shipping", "purchasecost"];
const isMoneyKey = (k) => moneyKeys.some((m) => k.toLowerCase().includes(m));
const isDateKey = (k) => /(?:at|date|on|time|expires|timestamp)$/i.test(k);
const fmtMoney = (n) => {
  const v = Number(n);
  return Number.isFinite(v) ? "BDT " + v.toLocaleString("en-BD", { minimumFractionDigits: 2 }) : n;
};
const roleLabel = (role) => String(role || "").replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const formatTaskDate = (value) => {
  if (!value) return "Not set";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? "Not set"
    : date.toLocaleString("en-BD", { dateStyle: "medium", timeStyle: "short" });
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
  const isTask = resource === "tasks";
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

  const keys = Object.keys(record).filter((k) => k !== "__v" && !(isTask && ["title", "description", "taskType"].includes(k)));
  const idVal = record[primaryKey] ?? record._id ?? record.id ?? id;

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:px-8 py-4">
      <div className="flex items-center justify-between mb-6">
        <Link to={`/staff/${resource}`} className="flex items-center gap-2 text-sm text-emerald-600 hover:text-emerald-700" title="Back to list">
          <ArrowLeft className="w-4 h-4" /> Back to {pageTitle}
        </Link>
        <h1 className="text-xl font-bold text-slate-900">{isTask ? "Task details" : pageTitle}</h1>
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
          {!isTask && <p className="text-xs text-slate-500">Record ID: <span className="font-mono text-slate-700">{String(idVal).slice(-8)}</span></p>}
        </div>
        {isTask && (
          <div className="space-y-5 px-5 py-5 sm:px-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">{workTypeLabel(record.taskType)}</p>
                <p className="mt-1 text-xs text-slate-500">Task number: {record.taskNumber || "Not assigned"}</p>
              </div>
              <div className="flex gap-2 text-xs font-semibold">
                <span className="rounded-full bg-slate-100 px-3 py-1 text-slate-700">{roleLabel(record.status) || "Unknown status"}</span>
                <span className="rounded-full bg-amber-50 px-3 py-1 text-amber-800">{roleLabel(record.priority) || "Normal priority"}</span>
              </div>
            </div>
            <section>
              <h2 className="text-xl font-bold text-slate-900">{record.title || "Untitled task"}</h2>
              <h3 className="mt-4 text-sm font-semibold text-slate-700">Description</h3>
              <p className="mt-1 whitespace-pre-wrap text-sm leading-6 text-slate-700">
                {String(record.description || "").trim() || "No description was provided for this task."}
              </p>
            </section>
            <div className="grid gap-3 sm:grid-cols-2">
              <TaskPerson label="Assigned to" person={record.assignedTo} fallbackName={record.assignedToName} fallbackRole={record.assignedToRole} emptyLabel="Unassigned" />
              <TaskPerson label="Assigned by" person={record.assignedBy} fallbackName={record.assignedByName} emptyLabel="Not recorded" />
            </div>
            <div className="grid gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
              <TaskField label="Work type" value={workTypeLabel(record.taskType)} />
              <TaskField label="Due date" value={formatTaskDate(record.dueDate)} />
              <TaskField label="Status" value={roleLabel(record.status) || "Unknown"} />
              <TaskField label="Priority" value={roleLabel(record.priority) || "Normal"} />
              {record.warehouse?.name && <TaskField label="Warehouse" value={record.warehouse.name} />}
            </div>
          </div>
        )}
        {!isTask && (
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
        )}
      </div>
      <p className="mt-4 text-xs text-slate-400">{isTask ? "Task visibility is enforced by your reporting and company scope." : "Field values come directly from the backend API for this record. Branch/warehouse scope enforced server-side."}</p>
    </div>
  );
};

const TaskPerson = ({ label, person, fallbackName, fallbackRole, emptyLabel }) => {
  const name = person && typeof person === "object" ? person.name : fallbackName;
  const role = person && typeof person === "object" ? person.role : fallbackRole;
  const email = person && typeof person === "object" ? person.email : "";
  return (
    <section className="rounded-xl border border-slate-200 p-4">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</h3>
      <p className="mt-2 font-semibold text-slate-900">{name || fallbackName || emptyLabel}</p>
      {role && <p className="mt-1 text-sm text-slate-600">Designation: {roleLabel(role)}</p>}
      {email && <p className="mt-1 break-all text-xs text-slate-500">{email}</p>}
    </section>
  );
};

const TaskField = ({ label, value }) => (
  <div>
    <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
    <p className="mt-1 font-medium text-slate-800">{value}</p>
  </div>
);

export default ResourceDetail;
