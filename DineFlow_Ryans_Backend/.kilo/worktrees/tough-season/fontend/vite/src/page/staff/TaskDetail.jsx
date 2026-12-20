import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, RefreshCw, Upload } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { workTypeLabel } from "../../utils/workTypes";

const employeeRoles = new Set(["admin", "business-owner", "branch-manager", "operations-manager", "warehouse-manager"]);
const label = (value) => String(value || "").replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const timeLabel = (value) => value ? new Date(value).toLocaleString() : "—";
const statusCanStart = (status) => ["assigned", "accepted", "blocked", "returned-for-rework"].includes(status);

export default function TaskDetail() {
  const { id } = useParams();
  const { userInfo } = useAuth();
  const [task, setTask] = useState(null);
  const [team, setTeam] = useState([]);
  const [assignedEmployee, setAssignedEmployee] = useState("");
  const [fulfillmentStage, setFulfillmentStage] = useState("order-picking");
  const [files, setFiles] = useState([]);
  const [resultValues, setResultValues] = useState({ quantity: "", accepted: "", damaged: "", text: "", notes: "", done: false });
  const [reviewComment, setReviewComment] = useState("");
  const [blockReason, setBlockReason] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await API.get(`/tasks/${id}`);
      const currentTask = data?.data || data;
      setTask(currentTask);
      setResultValues((previous) => ({
        ...previous,
        quantity: currentTask.result?.totalCountedQuantity ?? "",
        accepted: currentTask.result?.acceptedQuantity ?? "",
        damaged: currentTask.result?.damagedQuantity ?? "",
        text: currentTask.result?.text || "",
        notes: currentTask.result?.notes || "",
        done: currentTask.result?.done || false,
      }));
      const role = String(userInfo?.role || "").toLowerCase();
      if (employeeRoles.has(role)) {
        try {
          const roster = await API.get("/staff/team?limit=100");
          const payload = roster.data?.data;
          setTeam(Array.isArray(payload?.items) ? payload.items : []);
        } catch (requestError) {
          if (requestError.response?.status !== 403) throw requestError;
          setTeam([]);
        }
      } else {
        setTeam([]);
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to load task.");
    } finally {
      setLoading(false);
    }
  }, [id, userInfo?.role]);

  useEffect(() => { load(); }, [load]);

  const actorId = userInfo?._id || userInfo?.id;
  const isAssignee = String(task?.assignedTo?._id || task?.assignedTo || "") === String(actorId || "");
  const isAssigner = String(task?.assignedBy?._id || task?.assignedBy || "") === String(actorId || "");
  const taskType = String(task?.taskType || "").toLowerCase();
  const isStockCount = ["stock-counting", "stock-count", "stock-reconciliation"].includes(taskType);
  const isGoodsReceiving = ["grn-receiving", "goods-receiving", "goods-received"].includes(taskType);
  const isPickPack = ["order-picking", "order-packing", "pick-pack"].includes(taskType);
  const isDailyReport = ["daily-report", "daily-reporting"].includes(taskType);

  const updateStatus = async (status, note = "") => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await API.patch(`/tasks/${id}/status`, { status, note });
      setMessage(`Task marked ${label(status)}.`);
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to update task.");
    } finally {
      setSaving(false);
    }
  };

  const submitResult = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    const result = isStockCount
      ? { totalCountedQuantity: Number(resultValues.quantity), notes: resultValues.notes }
      : isGoodsReceiving
        ? { acceptedQuantity: Number(resultValues.accepted), damagedQuantity: Number(resultValues.damaged), notes: resultValues.notes }
        : isPickPack
          ? { done: resultValues.done, notes: resultValues.notes }
          : isDailyReport
            ? { text: resultValues.text, notes: resultValues.notes }
            : { text: resultValues.text, notes: resultValues.notes };
    try {
      if (files.length) {
        const formData = new FormData();
        formData.append("result", JSON.stringify(result));
        files.forEach((file) => formData.append("attachments", file));
        await API.post(`/tasks/${id}/submit`, formData);
      } else {
        await API.post(`/tasks/${id}/submit`, { result });
      }
      setFiles([]);
      setMessage("Work submitted to the task assigner for review.");
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to submit work.");
    } finally {
      setSaving(false);
    }
  };

  const review = async (decision) => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await API.post(`/tasks/${id}/review`, { decision, comment: reviewComment });
      setReviewComment("");
      setMessage(decision === "approve" ? "Work approved." : "Work returned for rework.");
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to review work.");
    } finally {
      setSaving(false);
    }
  };

  const createChildTask = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await API.post("/tasks", {
        title: task.title,
        description: task.description,
        taskType: task.taskType === "order-fulfillment" ? fulfillmentStage : task.taskType,
        assignedTo: assignedEmployee,
        parentTask: task._id,
        warehouse: task.warehouse?._id || task.warehouse || undefined,
        company: task.company?._id || task.company || undefined,
        branch: task.branch?._id || task.branch || undefined,
        relatedEntity: task.relatedEntity || undefined,
        relatedEntityId: task.relatedEntityId?._id || task.relatedEntityId || undefined,
        relatedEntityNumber: task.relatedEntityNumber || undefined,
        dueDate: task.dueDate || undefined,
      });
      setAssignedEmployee("");
      setMessage("Child task assigned and linked to this work chain.");
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to delegate task.");
    } finally {
      setSaving(false);
    }
  };

  const stockRows = useMemo(() => {
    const comparison = task?.result?.stockComparison;
    return Array.isArray(comparison) ? comparison : comparison ? [comparison] : [];
  }, [task?.result?.stockComparison]);

  if (loading) return <div className="p-12 text-center text-slate-500"><RefreshCw className="mx-auto mb-2 h-6 w-6 animate-spin" />Loading task…</div>;
  if (!task) return <div role="alert" className="m-6 rounded-xl bg-rose-50 p-4 text-rose-700">{error || "Task not found."}</div>;

  return (
    <div className="mx-auto max-w-5xl space-y-5 px-4 py-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/staff/tasks" className="inline-flex items-center gap-2 text-sm text-emerald-700 hover:underline"><ArrowLeft className="h-4 w-4" /> My Tasks</Link>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wide text-emerald-700">{workTypeLabel(task.taskType)} · {task.taskNumber}</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-900">{task.title}</h1>
          <p className="mt-1 text-sm text-slate-600">{task.description || "No task description provided."}</p>
        </div>
        <span className="rounded-full bg-slate-100 px-3 py-1 text-sm font-semibold text-slate-700">{label(task.status)}</span>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      {message && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</div>}

      <section className="grid gap-3 rounded-2xl border border-slate-200 bg-white p-5 sm:grid-cols-3">
        <p><span className="block text-xs uppercase text-slate-500">Assigned by</span><strong>{task.assignedBy?.name || task.assignedByName || "—"}</strong></p>
        <p><span className="block text-xs uppercase text-slate-500">Assigned to</span><strong>{task.assignedTo?.name || task.assignedToName || "Unassigned"}</strong></p>
        <p><span className="block text-xs uppercase text-slate-500">Due</span><strong>{timeLabel(task.dueDate)}</strong></p>
        {task.parentTask && <p><span className="block text-xs uppercase text-slate-500">Parent task</span><Link className="font-semibold text-emerald-700 hover:underline" to={`/staff/tasks/${task.parentTask._id}`}>{task.parentTask.taskNumber} · {task.parentTask.title}</Link></p>}
      </section>

      {task.blockedReason && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"><strong>Blocked:</strong> {task.blockedReason}</div>}

      {isAssignee && statusCanStart(task.status) && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Work status</h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {task.status === "assigned" && <button disabled={saving} onClick={() => updateStatus("accepted")} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Accept task</button>}
            {["accepted", "returned-for-rework", "blocked"].includes(task.status) && <button disabled={saving} onClick={() => updateStatus("in_progress")} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Start / resume work</button>}
            {task.status !== "blocked" && <button disabled={saving} onClick={() => {
              const reason = blockReason.trim();
              if (!reason) { setError("Enter a reason before blocking work."); return; }
              updateStatus("blocked", reason);
            }} className="rounded-lg border border-amber-300 px-4 py-2 text-sm font-semibold text-amber-800 disabled:opacity-50">Block task</button>}
            {task.status !== "blocked" && <input value={blockReason} onChange={(event) => setBlockReason(event.target.value)} placeholder="Block reason" className="min-w-48 rounded-lg border border-slate-300 px-3 py-2 text-sm" />}
          </div>
        </section>
      )}

      {isAssignee && ["in_progress", "in-progress"].includes(task.status) && (
        <form onSubmit={submitResult} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Submit work result</h2>
          {isStockCount && <label className="block text-sm font-medium text-slate-700">Total counted quantity
            <input required min="0" step="1" type="number" value={resultValues.quantity} onChange={(event) => setResultValues({ ...resultValues, quantity: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>}
          {isGoodsReceiving && <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm font-medium text-slate-700">Accepted quantity<input required min="0" step="1" type="number" value={resultValues.accepted} onChange={(event) => setResultValues({ ...resultValues, accepted: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
            <label className="text-sm font-medium text-slate-700">Damaged quantity<input required min="0" step="1" type="number" value={resultValues.damaged} onChange={(event) => setResultValues({ ...resultValues, damaged: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" /></label>
          </div>}
          {isPickPack && <label className="flex items-center gap-2 text-sm font-medium text-slate-700"><input type="checkbox" checked={resultValues.done} onChange={(event) => setResultValues({ ...resultValues, done: event.target.checked })} /> I completed the pick/pack work</label>}
          {(isDailyReport || (!isStockCount && !isGoodsReceiving && !isPickPack)) && <label className="block text-sm font-medium text-slate-700">{isDailyReport ? "Daily report" : "Result"}
            <textarea required rows={4} value={resultValues.text} onChange={(event) => setResultValues({ ...resultValues, text: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>}
          <label className="block text-sm font-medium text-slate-700">Notes
            <textarea rows={2} value={resultValues.notes} onChange={(event) => setResultValues({ ...resultValues, notes: event.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2" />
          </label>
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700"><Upload className="h-4 w-4" /> Attach files (PDF, CSV, JPEG, PNG, WebP)
            <input multiple type="file" accept=".pdf,.csv,.jpg,.jpeg,.png,.webp" onChange={(event) => setFiles([...event.target.files])} className="block max-w-full text-xs" />
          </label>
          {files.length > 0 && <p className="text-xs text-slate-500">{files.map((file) => file.name).join(", ")}</p>}
          <button disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{saving ? "Submitting…" : "Submit for review"}</button>
        </form>
      )}

      {task.result && <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-900">Submitted result</h2>
        <dl className="grid gap-2 text-sm sm:grid-cols-2">
          {task.result.totalCountedQuantity !== undefined && <ResultField label="Counted quantity" value={task.result.totalCountedQuantity} />}
          {task.result.acceptedQuantity !== undefined && <ResultField label="Accepted" value={task.result.acceptedQuantity} />}
          {task.result.damagedQuantity !== undefined && <ResultField label="Damaged" value={task.result.damagedQuantity} />}
          {task.result.done !== undefined && <ResultField label="Work done" value={task.result.done ? "Yes" : "No"} />}
          {task.result.text && <ResultField label="Report / result" value={task.result.text} />}
          {task.result.notes && <ResultField label="Notes" value={task.result.notes} />}
        </dl>
        {stockRows.length > 0 && <div className="overflow-x-auto">
          <h3 className="mb-2 text-sm font-semibold text-slate-800">System stock comparison</h3>
          <table className="w-full text-left text-sm"><thead><tr className="border-b text-xs uppercase text-slate-500"><th className="py-2">Product</th><th>Counted</th><th>System</th><th>Difference</th></tr></thead>
            <tbody>{stockRows.map((row, index) => <tr key={row.product?._id || index} className="border-b border-slate-100"><td className="py-2">{row.product?.name || "All products"}</td><td>{row.countedQuantity}</td><td>{row.systemQuantity}</td><td className={row.difference === 0 ? "text-emerald-700" : "font-semibold text-rose-700"}>{row.difference > 0 ? `+${row.difference}` : row.difference}</td></tr>)}</tbody>
          </table>
        </div>}
        {task.attachments?.length > 0 && <ul className="list-inside list-disc text-sm text-emerald-700">{task.attachments.map((file) => <li key={file.publicId || file.url}><a href={file.url} target="_blank" rel="noreferrer" className="hover:underline">{file.name}</a></li>)}</ul>}
        {task.reviewComment && <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-900"><strong>Review comment:</strong> {task.reviewComment}</p>}
      </section>}

      {isAssigner && task.status === "submitted" && <section className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5">
        <h2 className="font-semibold text-slate-900">Review submitted work</h2>
        <textarea value={reviewComment} onChange={(event) => setReviewComment(event.target.value)} rows={3} placeholder="Review comment (required when returning)" className="block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        <div className="flex flex-wrap gap-2">
          <button disabled={saving} onClick={() => review("approve")} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Approve</button>
          <button disabled={saving} onClick={() => {
            if (!reviewComment.trim()) { setError("Add a comment before returning work."); return; }
            review("return");
          }} className="rounded-lg border border-amber-300 bg-white px-4 py-2 text-sm font-semibold text-amber-800 disabled:opacity-50">Return for rework</button>
        </div>
      </section>}

      {isAssigner && task.status === "approved" && <button disabled={saving} onClick={async () => {
        setSaving(true);
        setError("");
        try { await API.post(`/tasks/${id}/close`); setMessage("Task closed."); await load(); }
        catch (requestError) { setError(requestError.response?.data?.message || requestError.message || "Unable to close task."); }
        finally { setSaving(false); }
      }} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Close approved task</button>}

      {isAssignee && !["submitted", "approved", "closed"].includes(task.status) && team.length > 0 && <form onSubmit={createChildTask} className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-5">
        {task.taskType === "order-fulfillment" && (
          <div className="min-w-48"><label className="block text-sm font-semibold text-slate-800">Fulfillment stage</label>
            <select value={fulfillmentStage} onChange={(event) => setFulfillmentStage(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="order-picking">Picking</option>
              <option value="order-packing">Packing</option>
            </select>
          </div>
        )}
        <div className="min-w-64 flex-1"><label className="block text-sm font-semibold text-slate-800">Delegate as a linked child task</label>
          <select required value={assignedEmployee} onChange={(event) => setAssignedEmployee(event.target.value)} className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">
            <option value="">Select a team member</option>
            {team
              .filter((member) => member.status === "active" && !member.isBlocked)
              .filter((member) => task.taskType !== "order-fulfillment" || String(member.role).toLowerCase() === "warehouse-operator")
              .map((member) => <option key={member._id} value={member._id}>{member.name} · {label(member.role)}</option>)}
          </select>
        </div>
        <button disabled={saving || !assignedEmployee} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Assign child task</button>
      </form>}

      {task.children?.length > 0 && <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 font-semibold text-slate-900">Child work and review chain</h2>
        <ul className="divide-y divide-slate-100">{task.children.map((child) => <li key={child._id} className="py-3">
          <div className="flex flex-wrap items-center justify-between gap-2"><Link to={`/staff/tasks/${child._id}`} className="font-medium text-emerald-700 hover:underline">{child.taskNumber} · {child.title}</Link><span className="text-xs font-semibold text-slate-600">{label(child.status)}</span></div>
          <p className="mt-1 text-xs text-slate-500">{child.assignedToName || "Unassigned"} · Submitted {timeLabel(child.submittedAt)} · Reviewed {timeLabel(child.approvedAt)}</p>
          {child.result?.totalCountedQuantity !== undefined && <p className="mt-1 text-xs text-slate-700">Counted {child.result.totalCountedQuantity}; system {child.result.stockComparison?.systemQuantity ?? "—"}; difference {child.result.stockComparison?.difference ?? "—"}</p>}
        </li>)}</ul>
      </section>}

      <section className="rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="mb-3 font-semibold text-slate-900">Task timestamps and audit trail</h2>
        <div className="mb-3 grid gap-2 text-xs text-slate-600 sm:grid-cols-3">
          <span>Accepted: {timeLabel(task.acceptedAt)}</span><span>Started: {timeLabel(task.startedAt)}</span><span>Submitted: {timeLabel(task.submittedAt)}</span>
          <span>Approved: {timeLabel(task.approvedAt)}</span><span>Returned: {timeLabel(task.returnedAt)}</span><span>Closed: {timeLabel(task.closedAt)}</span>
        </div>
        <ul className="divide-y divide-slate-100">{(task.history || []).slice().reverse().map((entry, index) => <li key={`${entry.status}-${entry.at}-${index}`} className="py-2 text-sm">
          <span className="font-medium text-slate-800">{label(entry.status)}</span> · {entry.actorName || "Employee"} · {timeLabel(entry.at)}
          {entry.note && <p className="mt-1 text-xs text-slate-500">{entry.note}</p>}
        </li>)}</ul>
      </section>
    </div>
  );
}

const ResultField = ({ label: name, value }) => (
  <div><dt className="text-xs uppercase text-slate-500">{name}</dt><dd className="font-medium text-slate-800">{value}</dd></div>
);
