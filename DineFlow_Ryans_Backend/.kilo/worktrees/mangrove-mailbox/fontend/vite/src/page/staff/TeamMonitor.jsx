import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { AlertTriangle, ArrowLeft, Bell, CheckCircle, Clock3, RefreshCw, Users } from "lucide-react";
import API from "../../services/api";
import { useWorkspace } from "../../context/WorkspaceContext";
import { WORK_TYPES, workTypeLabel } from "../../utils/workTypes";

const asArray = (value) => Array.isArray(value) ? value : [];
const employeeId = (employee) => String(employee?._id || employee?.id || "");
const dateLabel = (value) => value ? new Date(value).toLocaleString() : "No recorded activity";
const ageLabel = (hours) => `${Number(hours || 0).toFixed(1)}h`;
const payload = (response) => response?.data?.data ?? response?.data ?? {};
const roleLabel = (role) => String(role || "").replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const ACTIVITY_LABELS = {
  orders: "Orders",
  tasks: "Task events",
  ordersPicked: "Orders picked",
  ordersPacked: "Orders packed",
  grns: "GRNs received",
  shipments: "Shipments created",
  purchaseRequests: "Purchase requests",
  purchaseOrders: "Purchase orders",
  returns: "Returns",
  ticketsResolved: "Tickets resolved",
  tickets: "Ticket activity",
  tasks: "Tasks",
};

const TeamMonitor = ({ self = false }) => {
  const { employee, permissions = [] } = useWorkspace();
  const { employeeId: routeEmployeeId } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [tab, setTab] = useState(searchParams.get("tab") || "team");
  const [teamData, setTeamData] = useState({ items: [], total: 0, page: 1, pages: 0 });
  const [detail, setDetail] = useState(null);
  const [stuckData, setStuckData] = useState({ items: [], total: 0 });
  const [overdueData, setOverdueData] = useState({ items: [], total: 0 });
  const [approvals, setApprovals] = useState([]);
  const [branches, setBranches] = useState([]);
  const [filters, setFilters] = useState({ role: "", status: "", from: "", to: "", branch: "", page: 1 });
  const [notes, setNotes] = useState({});
  const [assignees, setAssignees] = useState({});
  const [assignFormOpen, setAssignFormOpen] = useState(false);
  const [assignForm, setAssignForm] = useState({ title: "", description: "", taskType: "manual", assignedTo: "", priority: "medium", dueDate: "" });
  const [busy, setBusy] = useState("");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const canViewTeam = permissions.includes("team.view");
  const canManageTeam = permissions.includes("team.reassign");
  const canRemind = permissions.includes("team.remind");
  const canAssignWork = permissions.includes("work.assign");
  const isGlobal = ["admin", "business-owner", "operations-manager"].includes(employee?.role);
  const branchQuery = useMemo(() => filters.branch ? { branch: filters.branch } : {}, [filters.branch]);

  useEffect(() => setTab(searchParams.get("tab") || "team"), [searchParams]);

  const query = useMemo(() => ({
    ...branchQuery,
    ...(filters.role ? { role: filters.role } : {}),
    ...(filters.status ? { status: filters.status } : {}),
    ...(filters.from ? { from: new Date(`${filters.from}T00:00:00.000Z`).toISOString() } : {}),
    ...(filters.to ? { to: new Date(`${filters.to}T23:59:59.999Z`).toISOString() } : {}),
    page: filters.page,
    limit: 25,
  }), [branchQuery, filters]);

  const loadRoster = useCallback(async () => {
    const response = await API.get("/staff/team", { params: query });
    const result = payload(response);
    setTeamData({ items: asArray(result.items), total: result.total || 0, page: result.page || 1, pages: result.pages || 0 });
  }, [query]);

  const loadStuck = useCallback(async () => {
    const response = await API.get("/staff/team/stuck", { params: { ...branchQuery, limit: 100 } });
    const result = payload(response);
    setStuckData({ items: asArray(result.items), total: result.total || 0 });
  }, [branchQuery]);

  const loadOverdue = useCallback(async () => {
    const response = await API.get("/staff/team/overdue", { params: { ...branchQuery, limit: 100 } });
    const result = payload(response);
    setOverdueData({ items: asArray(result.items), total: result.total || 0 });
  }, [branchQuery]);

  const loadApprovals = useCallback(async () => {
    const response = await API.get("/staff/team/approvals", { params: branchQuery });
    setApprovals(asArray(payload(response)));
  }, [branchQuery]);

  const loadDetail = useCallback(async () => {
    if (!routeEmployeeId) {
      setDetail(null);
      return;
    }
    const response = await API.get(`/staff/team/${routeEmployeeId}`, { params: { ...branchQuery, limit: 50 } });
    setDetail(payload(response));
  }, [branchQuery, routeEmployeeId]);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      if (self) {
        const response = await API.get("/staff/my-work", { params: { limit: 50 } });
        setDetail(payload(response));
      } else {
        await Promise.all([loadRoster(), loadStuck(), loadOverdue(), loadApprovals(), loadDetail()]);
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to load team work.");
    } finally {
      setLoading(false);
    }
  }, [loadApprovals, loadDetail, loadOverdue, loadRoster, loadStuck, self]);

  useEffect(() => {
    if (!self && canViewTeam && isGlobal) {
      API.get("/branches", { params: { limit: 100, ...(employee?.company ? { company: employeeId({ _id: employee.company }) } : {}) } })
        .then((response) => {
          const result = payload(response);
          setBranches(asArray(result.items || result));
        })
        .catch((requestError) => setError(requestError.response?.data?.message || "Unable to load branches."));
    }
  }, [canViewTeam, employee?.company, isGlobal, self]);

  useEffect(() => {
    if (self || canViewTeam) refresh();
  }, [canViewTeam, refresh, self]);

  const setFilter = (key) => (event) => {
    setFilters((current) => ({ ...current, [key]: event.target.value, page: 1 }));
  };

  const changeTab = (nextTab) => {
    setTab(nextTab);
    setSearchParams((current) => {
      const next = new URLSearchParams(current);
      if (nextTab === "team") next.delete("tab");
      else next.set("tab", nextTab);
      return next;
    });
  };

  const actionQuery = () => filters.branch ? `?branch=${encodeURIComponent(filters.branch)}` : "";
  const act = async (task, action, body = {}) => {
    const key = `${task._id}:${action}`;
    setBusy(key);
    setError("");
    try {
      const route = `/staff/team/work/${task._id}/${action}${actionQuery()}`;
      if (action === "reassign") await API.patch(route, body);
      else await API.post(route, body);
      await refresh();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "The action failed.");
    } finally {
      setBusy("");
    }
  };

  const approvePurchaseRequest = async (item) => {
    const key = `${item._id}:approve`;
    setBusy(key);
    setError("");
    try {
      await API.post(`/staff/team/approvals/purchase-requests/${item._id}/approve${actionQuery()}`);
      await refresh();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Approval was not authorized.");
    } finally {
      setBusy("");
    }
  };

  const assignWork = async (event) => {
    event.preventDefault();
    const target = teamData.items.find((member) => employeeId(member) === assignForm.assignedTo);
    if (!target || !assignForm.title.trim()) return;
    setBusy("assign-work");
    setError("");
    try {
      await API.post("/tasks", {
        title: assignForm.title.trim(),
        description: assignForm.description.trim(),
        taskType: assignForm.taskType,
        assignedTo: employeeId(target),
        company: employee?.company?._id || employee?.company,
        branch: target.branch?._id || target.branch || undefined,
        priority: assignForm.priority,
        dueDate: assignForm.dueDate ? new Date(assignForm.dueDate).toISOString() : undefined,
      });
      setAssignFormOpen(false);
      setAssignForm({ title: "", description: "", taskType: "manual", assignedTo: "", priority: "medium", dueDate: "" });
      await refresh();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to assign this work.");
    } finally {
      setBusy("");
    }
  };

  const verifyCompletion = async (task) => {
    setBusy(task._id);
    setError("");
    try {
      await API.patch(`/tasks/${task._id}/status`, { status: "completed" });
      await refresh();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to verify this work.");
    } finally {
      setBusy("");
    }
  };

  const renderTask = (task, allowActions = true, allowVerification = false) => (
    <article key={task._id} className="rounded-xl border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Link to={task.link || "#"} className="font-semibold text-slate-900 hover:text-emerald-700">{task.title || task.taskNumber}</Link>
          <p className="mt-1 text-xs text-slate-500">{workTypeLabel(task.taskType)} · {task.status} · age {ageLabel(task.ageHours)}</p>
          {task.description && <p className="mt-2 whitespace-pre-wrap text-sm text-slate-700">{task.description}</p>}
          {task.result && (
            <dl className="mt-3 grid gap-2 rounded-lg bg-slate-50 p-3 text-xs text-slate-700 sm:grid-cols-2">
              {task.result.totalCountedQuantity !== undefined && <div><dt className="font-semibold">Counted quantity</dt><dd>{task.result.totalCountedQuantity}</dd></div>}
              {task.result.acceptedQuantity !== undefined && <div><dt className="font-semibold">Accepted</dt><dd>{task.result.acceptedQuantity}</dd></div>}
              {task.result.damagedQuantity !== undefined && <div><dt className="font-semibold">Damaged</dt><dd>{task.result.damagedQuantity}</dd></div>}
              {task.result.done !== undefined && <div><dt className="font-semibold">Work done</dt><dd>{task.result.done ? "Yes" : "No"}</dd></div>}
              {task.result.text && <div className="sm:col-span-2"><dt className="font-semibold">Report / result</dt><dd className="whitespace-pre-wrap">{task.result.text}</dd></div>}
              {task.result.notes && <div className="sm:col-span-2"><dt className="font-semibold">Notes</dt><dd className="whitespace-pre-wrap">{task.result.notes}</dd></div>}
            </dl>
          )}
          {task.result?.stockComparison && (
            <p className="mt-2 text-xs font-semibold text-slate-700">
              Stock difference: {Array.isArray(task.result.stockComparison)
                ? task.result.stockComparison.map((row) => row.difference).join(", ")
                : `${task.result.stockComparison.difference > 0 ? "+" : ""}${task.result.stockComparison.difference}`}
            </p>
          )}
          {task.attachments?.length > 0 && (
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              {task.attachments.map((file) => (
                <a key={file.publicId || file.url} href={file.url} target="_blank" rel="noreferrer" className="font-medium text-emerald-700 hover:underline">{file.name}</a>
              ))}
            </div>
          )}
          {task.reviewComment && <p className="mt-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900"><strong>Review:</strong> {task.reviewComment}</p>}
          {task.overdue && <p className="mt-1 text-xs font-semibold text-rose-700">Overdue</p>}
          {task.availabilityWarning && <p className="mt-1 text-xs font-semibold text-amber-800">{task.availabilityWarning} Suggested action: reassign.</p>}
          {task.thresholdHours && <p className="mt-1 text-xs text-amber-800">Waiting on {task.waitingOn} · {task.reason} · SLA {task.thresholdHours}h</p>}
        </div>
        {task.link && <a className="text-xs font-medium text-emerald-700 hover:underline" href={task.link}>Open record</a>}
      </div>
      {allowActions && !self && (
        <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
          {canManageTeam && (
            <>
              <select
                aria-label={`Reassign ${task.title}`}
                value={assignees[task._id] || ""}
                onChange={(event) => setAssignees((current) => ({ ...current, [task._id]: event.target.value }))}
                className="h-9 max-w-56 rounded-lg border border-slate-300 px-2 text-xs"
              >
                <option value="">Reassign to…</option>
                {teamData.items.filter((member) => member.status === "active" && !member.isBlocked).map((member) => (
                  <option key={member._id} value={member._id}>{member.name}</option>
                ))}
              </select>
              <button
                disabled={!assignees[task._id] || Boolean(busy)}
                onClick={() => act(task, "reassign", { assignedTo: assignees[task._id], note: notes[task._id] || "" })}
                className="rounded-lg bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"
              >Reassign</button>
              <input
                aria-label={`Note for ${task.title}`}
                value={notes[task._id] || ""}
                onChange={(event) => setNotes((current) => ({ ...current, [task._id]: event.target.value }))}
                placeholder="Add note"
                className="h-9 min-w-32 rounded-lg border border-slate-300 px-2 text-xs"
              />
              <button disabled={!notes[task._id]?.trim() || Boolean(busy)} onClick={() => act(task, "note", { note: notes[task._id] })} className="rounded-lg border border-slate-300 px-3 py-2 text-xs disabled:opacity-40">Save note</button>
              {canRemind && <button disabled={Boolean(busy)} onClick={() => act(task, "remind")} className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-2 text-xs disabled:opacity-40"><Bell size={13} /> Remind</button>}
              <button disabled={Boolean(busy)} onClick={() => act(task, "escalate", { note: notes[task._id] || "" })} className="rounded-lg border border-amber-300 px-3 py-2 text-xs text-amber-800 disabled:opacity-40">Escalate</button>
            </>
          )}
        </div>
      )}
      {allowVerification && task.status === "done" && (
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3">
          <p className="text-xs font-medium text-amber-800">Awaiting manager verification</p>
          {(canAssignWork || canManageTeam) && (
            <button type="button" disabled={Boolean(busy)} onClick={() => verifyCompletion(task)} className="rounded-lg bg-emerald-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
              Verify completion
            </button>
          )}
        </div>
      )}
    </article>
  );

  const renderTimeline = (events) => asArray(events).length ? (
    <ol className="divide-y divide-slate-100 rounded-xl border border-slate-200 bg-white">
      {asArray(events).map((event) => (
        <li key={event._id} className="flex flex-wrap items-center justify-between gap-2 p-4 text-sm">
          <div>
            <p className="font-medium text-slate-900">{event.action} · {event.entity || "record"}</p>
            <p className="mt-1 text-xs text-slate-500">{dateLabel(event.timestamp)}{event.entityId ? ` · ${event.entityId}` : ""}</p>
          </div>
          {event.link && <Link to={event.link} className="text-xs font-semibold text-emerald-700 hover:underline">Open record</Link>}
        </li>
      ))}
    </ol>
  ) : <p className="rounded-xl border border-dashed border-slate-300 bg-white p-6 text-center text-sm text-slate-500">No audit activity is recorded for this period.</p>;

  if (!self && !canViewTeam) {
    return <AccessDenied />;
  }

  const roster = teamData.items;
  const currentDetailEmployee = detail?.employee;
  const detailTasks = self ? detail?.workQueue : detail?.workQueue;
  const activityItems = self ? detail?.activity : detail?.activity?.items;
  const tabs = [
    ["team", "Team"],
    ["stuck", "Stuck work (" + stuckData.total + ")"],
    ["overdue", "Overdue (" + overdueData.total + ")"],
    ["approvals", "Approvals (" + approvals.length + ")"],
    ["reviews", "Pending Reviews"]
  ];

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-3 py-5 sm:px-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          {routeEmployeeId && <button onClick={() => navigate(`/staff/team${searchParams.toString() ? `?${searchParams}` : ""}`)} aria-label="Back to team" className="rounded-lg border border-slate-300 bg-white p-2 text-slate-600"><ArrowLeft size={17} /></button>}
          <div>
            <h1 className="text-2xl font-bold text-slate-900">{self ? "My Work" : currentDetailEmployee?.name || "My Team"}</h1>
            <p className="text-sm text-slate-500">{self ? "Your recorded activity and assigned work." : currentDetailEmployee ? `${roleLabel(currentDetailEmployee.role)} · activity and assigned work` : "Branch roster, work activity, and items waiting beyond SLA."}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {!self && !routeEmployeeId && canAssignWork && (
            <button onClick={() => setAssignFormOpen(true)} className="rounded-lg bg-emerald-700 px-3 py-2 text-sm font-semibold text-white">Assign work</button>
          )}
          <button onClick={refresh} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-700"><RefreshCw size={15} /> Refresh</button>
        </div>
      </header>

      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error}</div>}
      {loading ? <div className="rounded-xl bg-white p-12 text-center text-slate-500"><RefreshCw className="mx-auto mb-2 animate-spin" />Loading recorded work…</div> : null}

      {!loading && !error && !self && !routeEmployeeId && (
        <>
          <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-3">
            {isGlobal && (
              <select value={filters.branch} onChange={setFilter("branch")} aria-label="Filter by branch" className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
                <option value="">All branches</option>
                {branches.map((branch) => <option key={branch._id} value={branch._id}>{branch.name}</option>)}
              </select>
            )}
            <select value={filters.role} onChange={setFilter("role")} aria-label="Filter by role" className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
              <option value="">All roles</option>
              {["branch-manager", "operations-manager", "warehouse-manager", "warehouse-operator", "procurement-manager", "customer-support-agent", "delivery-coordinator", "sales-representative", "accountant", "marketing-manager", "product-manager"].map((role) => <option key={role} value={role}>{roleLabel(role)}</option>)}
            </select>
            <select value={filters.status} onChange={setFilter("status")} aria-label="Filter by status" className="h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm">
              <option value="">All statuses</option><option value="active">Active</option><option value="inactive">Inactive</option>
            </select>
            <label className="text-xs text-slate-500">From <input type="date" value={filters.from} onChange={setFilter("from")} className="ml-1 h-10 rounded-lg border border-slate-300 px-2 text-sm text-slate-800" /></label>
            <label className="text-xs text-slate-500">To <input type="date" value={filters.to} onChange={setFilter("to")} className="ml-1 h-10 rounded-lg border border-slate-300 px-2 text-sm text-slate-800" /></label>
          </div>

          <nav className="flex gap-2 border-b border-slate-200">
            {tabs.map(([key, label]) => (
              <button key={key} onClick={() => changeTab(key)} className={`border-b-2 px-4 py-3 text-sm font-semibold ${tab === key ? "border-emerald-600 text-emerald-700" : "border-transparent text-slate-500"}`}>{label}</button>
            ))}
          </nav>

          {tab === "team" && (
            <>
              {roster.length === 0 ? <EmptyState text="No employees are assigned to this scope." /> : (
                <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                  <table className="w-full min-w-[900px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{["Employee", "Role / status", "Attendance today", "Last activity", "Open", "Overdue", "Work counts"].map((label) => <th key={label} className="px-4 py-3">{label}</th>)}</tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {roster.map((member) => (
                        <tr key={member._id} className="hover:bg-slate-50">
                          <td className="px-4 py-3"><Link to={`/staff/team/${member._id}${searchParams.toString() ? `?${searchParams}` : ""}`} className="font-semibold text-emerald-700 hover:underline">{member.name}</Link></td>
                          <td className="px-4 py-3">{roleLabel(member.role)}<span className={`ml-2 rounded-full px-2 py-1 text-xs ${member.status === "active" && !member.isBlocked ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"}`}>{member.isBlocked ? "blocked" : member.status}</span></td>
                          <td className="px-4 py-3">
                            <span className="font-medium">{roleLabel(member.attendance?.status || "not-recorded")}</span>
                            {member.attendance?.checkInAt && <span className="block text-xs text-slate-500">In {dateLabel(member.attendance.checkInAt)}</span>}
                            {member.attendance?.checkOutAt && <span className="block text-xs text-slate-500">Out {dateLabel(member.attendance.checkOutAt)}</span>}
                            {member.attendance?.earlyLeaveReason && <span className="block text-xs text-amber-700">Early leave: {member.attendance.earlyLeaveReason}</span>}
                            {member.attendance?.absenceReason && <span className="block text-xs text-rose-700">{member.attendance.absenceReason}</span>}
                            {member.attendance?.lateMinutes > 0 && <span className="block text-xs text-amber-700">Late by {member.attendance.lateMinutes} min</span>}
                          </td>
                          <td className="px-4 py-3">{dateLabel(member.activity?.lastActivityAt)}</td>
                          <td className="px-4 py-3">{member.openTasks}</td>
                          <td className="px-4 py-3">{member.overdueTasks}</td>
                          <td className="px-4 py-3">
                            <div className="mb-1 text-[11px] font-semibold text-slate-700">
                              Assigned {member.assigned || 0} ·{" "}
                              {member.submitted > 0
                                ? <Link to={`/staff/team/${member._id}${searchParams.toString() ? `?${searchParams}` : ""}`} className="text-emerald-700 hover:underline">Submitted {member.submitted}</Link>
                                : `Submitted ${member.submitted || 0}`} ·
                              {" "}Approved {member.approved || 0} · Returned {member.returned || 0} · Overdue {member.overdue || 0}
                            </div>
                            <div className="mb-1 text-[11px] text-slate-600">
                              Picked {member.ordersPicked || 0} · Packed {member.ordersPacked || 0} · GRNs {member.grns || 0} · Shipments {member.shipments || 0}
                            </div>
                            <div className="text-[11px] text-slate-500">Today: {Object.entries(member.activity?.todayByType || {}).map(([type, count]) => `${ACTIVITY_LABELS[type] || type} ${count}`).join(", ") || "No recorded events"}</div>
                            <div className="text-[11px] text-slate-500">This week: {Object.entries(member.activity?.weekByType || {}).map(([type, count]) => `${ACTIVITY_LABELS[type] || type} ${count}`).join(", ") || "No recorded events"}</div>
                            {filters.from || filters.to ? <div className="text-[11px] text-slate-500">Selected range: {Object.entries(member.activity?.byType || {}).map(([type, count]) => `${ACTIVITY_LABELS[type] || type} ${count}`).join(", ") || "No recorded events"}</div> : null}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {teamData.pages > 1 && <Pagination page={teamData.page} pages={teamData.pages} onPage={(page) => setFilters((current) => ({ ...current, page }))} />}
            </>
          )}
          {tab === "stuck" && (stuckData.items.length ? <div className="space-y-3">{stuckData.items.map((task) => renderTask(task))}</div> : <EmptyState text="No work items are beyond their configured SLA." />)}
          {tab === "overdue" && (overdueData.items.length ? <div className="space-y-3">{overdueData.items.map((task) => renderTask(task))}</div> : <EmptyState text="No open tasks are past their due date." />)}
          {tab === "approvals" && (approvals.length ? <div className="space-y-3">{approvals.map((item) => (
            <article key={item._id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white p-4">
              <div>
                <Link to={item.link} className="font-semibold text-slate-900 hover:text-emerald-700">{item.title}</Link>
                <p className="mt-1 text-xs text-slate-500">Purchase request · {item.status} · age {ageLabel(item.ageHours)} · requested by {item.requestedBy?.name || "Employee"} · {item.targetWarehouse?.name || "Warehouse"}</p>
              </div>
              <div className="flex gap-2">
                <Link to={item.link} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700">Review</Link>
                <button disabled={Boolean(busy)} onClick={() => approvePurchaseRequest(item)} className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40"><CheckCircle size={13} /> Approve</button>
              </div>
            </article>
          ))}</div> : <EmptyState text="No purchase requests are awaiting approval in this scope." />)}
          {tab === "reviews" && (
            <>
              {roster.length > 0 ? (
                <div className="space-y-3">
                  {roster.filter((member) => member.submitted > 0).map((member) => (
                    <article key={member._id} className="rounded-xl border border-slate-200 bg-white p-4">
                      <div className="flex items-center justify-between">
                        <div>
                          <Link to={`/staff/team/${member._id}${searchParams.toString() ? `?${searchParams}` : ""}`} className="font-semibold text-slate-900 hover:text-emerald-700">{member.name}</Link>
                          <p className="mt-1 text-xs text-slate-500">{roleLabel(member.role)} · {member.submitted} submitted work awaiting review</p>
                        </div>
                        <Link to={`/staff/team/${member._id}${searchParams.toString() ? `?${searchParams}` : ""}`} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700">Review</Link>
                      </div>
                    </article>
                  ))}
                  {roster.filter((member) => member.submitted > 0).length === 0 && <EmptyState text="No submitted work awaiting review." />}
                </div>
              ) : <EmptyState text="No team members found." />}
            </>
          )}
        </>
      )}

      {!loading && !error && (self || routeEmployeeId) && (
        <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Clock3 size={18} /> Activity timeline</h2>
            {renderTimeline(activityItems)}
          </section>
          <section className="space-y-3">
            <h2 className="text-lg font-bold text-slate-900">Current work queue</h2>
            {asArray(detailTasks).length ? asArray(detailTasks).map((task) => renderTask(task, !self)) : <EmptyState text="No assigned open work items." />}
            {asArray(detail?.completed).length > 0 && (
              <>
                <h3 className="pt-3 font-semibold text-slate-700">Submitted &amp; reviewed work</h3>
                {detail.completed.map((task) => renderTask(task, false, !self && canViewTeam))}
              </>
            )}
          </section>
        </div>
      )}
      {assignFormOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4">
          <form onSubmit={assignWork} className="w-full max-w-xl space-y-4 rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-slate-900">Assign work</h2>
              <button type="button" aria-label="Close assignment form" onClick={() => setAssignFormOpen(false)} className="rounded-lg px-2 py-1 text-slate-500 hover:bg-slate-100">Close</button>
            </div>
            <label className="block text-sm font-medium text-slate-700">Title
              <input required value={assignForm.title} onChange={(event) => setAssignForm((form) => ({ ...form, title: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3" />
            </label>
            <label className="block text-sm font-medium text-slate-700">Assignee
              <select required value={assignForm.assignedTo} onChange={(event) => setAssignForm((form) => ({ ...form, assignedTo: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3">
                <option value="">Select a team member</option>
                {teamData.items.filter((member) => member.status === "active" && !member.isBlocked && employeeId(member) !== employeeId(employee)).map((member) => (
                  <option key={employeeId(member)} value={employeeId(member)}>{member.name} · {roleLabel(member.role)}</option>
                ))}
              </select>
            </label>
            <div className="grid gap-4 sm:grid-cols-2">
              <label className="block text-sm font-medium text-slate-700">Work type
                <select value={assignForm.taskType} onChange={(event) => setAssignForm((form) => ({ ...form, taskType: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3">
                  {WORK_TYPES.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label className="block text-sm font-medium text-slate-700">Priority
                <select value={assignForm.priority} onChange={(event) => setAssignForm((form) => ({ ...form, priority: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3">
                  {["low", "medium", "high", "urgent"].map((priority) => <option key={priority} value={priority}>{roleLabel(priority)}</option>)}
                </select>
              </label>
            </div>
            <label className="block text-sm font-medium text-slate-700">Description
              <textarea value={assignForm.description} onChange={(event) => setAssignForm((form) => ({ ...form, description: event.target.value }))} rows={3} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2" />
            </label>
            <label className="block text-sm font-medium text-slate-700">Due date
              <input type="datetime-local" value={assignForm.dueDate} onChange={(event) => setAssignForm((form) => ({ ...form, dueDate: event.target.value }))} className="mt-1 h-10 w-full rounded-lg border border-slate-300 px-3" />
            </label>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAssignFormOpen(false)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm">Cancel</button>
              <button type="submit" disabled={busy === "assign-work"} className="rounded-lg bg-emerald-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">{busy === "assign-work" ? "Assigning…" : "Assign task"}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};

const Pagination = ({ page, pages, onPage }) => (
  <div className="flex items-center justify-between text-sm text-slate-600">
    <span>Page {page} of {pages}</span>
    <div className="flex gap-2">
      <button disabled={page <= 1} onClick={() => onPage(page - 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 disabled:opacity-40">Previous</button>
      <button disabled={page >= pages} onClick={() => onPage(page + 1)} className="rounded-lg border border-slate-300 bg-white px-3 py-2 disabled:opacity-40">Next</button>
    </div>
  </div>
);

const EmptyState = ({ text }) => <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-sm text-slate-500"><Users className="mx-auto mb-2 text-slate-400" size={20} />{text}</div>;
const AccessDenied = () => <div className="mx-auto max-w-lg rounded-xl border border-amber-200 bg-white p-8 text-center"><AlertTriangle className="mx-auto mb-3 text-amber-600" /><h1 className="font-bold text-slate-900">Team access required</h1><p className="mt-2 text-sm text-slate-600">Your role can view only your own work log.</p><Link to="/staff/my-work" className="mt-4 inline-block text-sm font-semibold text-emerald-700">Open My Work</Link></div>;

export default TeamMonitor;
