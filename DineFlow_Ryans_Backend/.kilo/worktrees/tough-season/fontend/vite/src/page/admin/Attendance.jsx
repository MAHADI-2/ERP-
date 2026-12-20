import { useCallback, useEffect, useMemo, useState } from "react";
import { Clock3, LogIn, LogOut, RefreshCw } from "lucide-react";
import API from "../../services/api";
import { useWorkspace } from "../../context/WorkspaceContext";
import { useSearchParams } from "react-router-dom";

const todayLocal = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Dhaka" }).format(new Date());
const clock = (value) => value ? new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—";
const label = (value) => String(value || "").replace(/-/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const payload = (response) => response?.data?.data ?? response?.data;

export default function Attendance() {
  const { employee, permissions = [] } = useWorkspace();
  const [searchParams] = useSearchParams();
  const filterEmployee = searchParams.get("employee") || "";
  const fromDate = searchParams.get("fromDate") || "";
  const toDate = searchParams.get("toDate") || "";
  const [records, setRecords] = useState([]);
  const [leaveRequests, setLeaveRequests] = useState([]);
  const [teamLeaveRequests, setTeamLeaveRequests] = useState([]);
  const [teamAttendance, setTeamAttendance] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [companyFilter, setCompanyFilter] = useState("");
  const [monthFilter, setMonthFilter] = useState(() => new Date().toISOString().slice(0, 7));
  const [periodMode, setPeriodMode] = useState("month");
  const [yearFilter, setYearFilter] = useState(() => String(new Date().getFullYear()));
  const [employeeFilter, setEmployeeFilter] = useState("");
  const [balances, setBalances] = useState([]);
  const [teamEmployees, setTeamEmployees] = useState([]);
  const [today, setToday] = useState(null);
  const [workDate, setWorkDate] = useState("");
  const [checkInReason, setCheckInReason] = useState("");
  const [checkOutReason, setCheckOutReason] = useState("");
  const [leaveForm, setLeaveForm] = useState({ leaveType: "annual", fromDate: "", toDate: "", reason: "" });
  const [reviewComments, setReviewComments] = useState({});
  const [balanceForm, setBalanceForm] = useState({ employeeId: "", leaveType: "annual", year: new Date().getFullYear(), allocatedDays: "" });
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const canConfigureBalances = ["admin", "business-owner"].includes(String(employee?.role || "").toLowerCase());
  const canReviewLeave = permissions.includes("employee.view");
  const normalizedRole = String(employee?.role || "").toLowerCase().replace(/_/g, "-");
  const canViewAttendanceSheet = canReviewLeave || ["admin", "super-admin", "business-owner", "accountant"].includes(normalizedRole);
  const hasEmployeeCompany = Boolean(employee?.company);
  const actorId = employee?.id || employee?._id;
  const attendanceFrom = periodMode === "year" ? `${yearFilter}-01-01` : `${monthFilter}-01`;
  const attendanceTo = periodMode === "year" ? `${yearFilter}-12-31` : `${monthFilter}-31`;

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const requests = [
        API.get("/attendance/mine?limit=60"),
        API.get("/leave-requests/mine?limit=100"),
        hasEmployeeCompany ? API.get("/leave-balances/mine") : Promise.resolve({ data: { data: { balances: [] } } }),
        (canViewAttendanceSheet && (filterEmployee || employeeFilter))
          ? API.get("/attendance", { params: {
            employee: employeeFilter || filterEmployee,
            fromDate: employeeFilter ? attendanceFrom : (fromDate || attendanceFrom),
            toDate: employeeFilter ? attendanceTo : (toDate || attendanceTo),
            limit: 100,
            ...(companyFilter ? { company: companyFilter } : {}),
          } })
          : Promise.resolve(null),
        canViewAttendanceSheet
          ? API.get("/attendance", { params: {
            limit: 500,
            ...(companyFilter ? { company: companyFilter } : {}),
            ...(employeeFilter ? { employee: employeeFilter } : {}),
            fromDate: attendanceFrom,
            toDate: attendanceTo,
          } })
          : Promise.resolve(null),
        ["admin", "super-admin"].includes(normalizedRole)
          ? API.get("/companies?limit=100")
          : Promise.resolve(null),
      ];
      const [attendanceResponse, ownLeaveResponse, balanceResponse, scopedAttendanceResponse, directReportAttendanceResponse, companiesResponse] = await Promise.all(requests);
      const attendanceData = payload(attendanceResponse);
      const scopedAttendanceData = scopedAttendanceResponse ? payload(scopedAttendanceResponse) : null;
      setRecords(Array.isArray(scopedAttendanceData?.items)
        ? scopedAttendanceData.items
        : Array.isArray(attendanceData?.items) ? attendanceData.items : []);
      setTeamAttendance(Array.isArray(payload(directReportAttendanceResponse)?.items)
        ? payload(directReportAttendanceResponse).items
        : []);
      const companyPayload = companiesResponse ? payload(companiesResponse) : null;
      const companyItems = Array.isArray(companyPayload?.items) ? companyPayload.items : Array.isArray(companyPayload) ? companyPayload : [];
      setCompanies(companyItems);
      if (!employee?.company && ["admin", "super-admin"].includes(normalizedRole) && !companyFilter && companyItems.length === 1) {
        setCompanyFilter(companyItems[0]._id);
      }
      setLeaveRequests(Array.isArray(payload(ownLeaveResponse)) ? payload(ownLeaveResponse) : []);
      const balanceData = payload(balanceResponse);
      setBalances(Array.isArray(balanceData?.balances) ? balanceData.balances : []);
      const currentWorkDate = attendanceData?.currentWorkDate || todayLocal();
      setWorkDate(currentWorkDate);
      setToday((attendanceData?.items || []).find((item) => item.workDate === currentWorkDate) || null);
      if (canReviewLeave || canConfigureBalances) {
        const [teamResponse, employeesResponse] = await Promise.all([
          canReviewLeave ? API.get("/leave-requests", { params: {
            limit: 500,
            fromDate: attendanceFrom,
            toDate: attendanceTo,
          } }) : Promise.resolve({ data: { data: [] } }),
          canConfigureBalances ? API.get("/employees?limit=100") : Promise.resolve({ data: { data: [] } }),
        ]);
        const team = Array.isArray(payload(teamResponse)) ? payload(teamResponse) : [];
        setTeamLeaveRequests(team);
        setLeaveRequests((previous) => {
          const own = Array.isArray(payload(ownLeaveResponse)) ? payload(ownLeaveResponse) : [];
          const byId = new Map([...own, ...team].map((item) => [item._id, item]));
          return [...byId.values()];
        });
        if (canConfigureBalances) {
          /*
           * Balances are editable only by owners and administrators; team leave
           * requests are independently visible to managers with employee.view.
           */
          const employeeData = payload(employeesResponse);
          const list = Array.isArray(employeeData?.items) ? employeeData.items : Array.isArray(employeeData) ? employeeData : [];
          setTeamEmployees(list);
        }
      }
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to load attendance and leave.");
    } finally {
      setLoading(false);
    }
  }, [attendanceFrom, attendanceTo, canConfigureBalances, canReviewLeave, canViewAttendanceSheet, companyFilter, employeeFilter, filterEmployee, fromDate, hasEmployeeCompany, normalizedRole, monthFilter, toDate, yearFilter]);

  useEffect(() => { load(); }, [load]);

  const punch = async (action) => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await API.post(`/attendance/check-${action}`, {
        reason: action === "in" ? checkInReason : checkOutReason,
        ...(companyFilter ? { company: companyFilter } : {}),
      });
      setMessage(action === "in" ? "Check-in recorded." : "Check-out recorded.");
      if (action === "in") setCheckInReason("");
      else setCheckOutReason("");
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || `Unable to check ${action}.`);
    } finally {
      setSaving(false);
    }
  };

  const requestLeave = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await API.post("/leave-requests", leaveForm);
      setLeaveForm({ leaveType: "annual", fromDate: "", toDate: "", reason: "" });
      setMessage("Leave request submitted to your direct manager.");
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to submit leave request.");
    } finally {
      setSaving(false);
    }
  };

  const reviewLeave = async (request, decision) => {
    setSaving(true);
    setError("");
    setMessage("");
    try {
      const response = await API.patch(`/leave-requests/${request._id}/review`, { decision, comment: reviewComments[request._id] || "" });
      const updated = payload(response) || {
        ...request,
        status: decision === "approve" ? "approved" : "rejected",
        reviewComment: reviewComments[request._id] || "",
      };
      setTeamLeaveRequests((current) => current.map((item) =>
        String(item._id) === String(request._id) ? { ...item, ...updated } : item
      ));
      setLeaveRequests((current) => current.map((item) =>
        String(item._id) === String(request._id) ? { ...item, ...updated } : item
      ));
      setMessage(`Leave request ${decision === "approve" ? "approved" : "rejected"}.`);
      setReviewComments((current) => ({ ...current, [request._id]: "" }));
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to review leave request.");
    } finally {
      setSaving(false);
    }
  };

  const configureBalance = async (event) => {
    event.preventDefault();
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await API.put(`/employees/${balanceForm.employeeId}/leave-balances`, {
        year: Number(balanceForm.year),
        leaveType: balanceForm.leaveType,
        allocatedDays: Number(balanceForm.allocatedDays),
      });
      setMessage("Leave balance updated.");
      setBalanceForm((current) => ({ ...current, allocatedDays: "" }));
      await load();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to update leave balance.");
    } finally {
      setSaving(false);
    }
  };

  const pendingReviews = useMemo(() => leaveRequests.filter((request) =>
    request.status === "pending" && String(request.employee?.reportsTo || "") === String(actorId || "")
  ), [actorId, leaveRequests]);
  const canCheckIn = !today?.checkInAt && today?.status !== "on-leave";
  const canCheckOut = Boolean(today?.checkInAt && !today?.checkOutAt);

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div><h1 className="text-2xl font-bold text-slate-900">Attendance &amp; Leave</h1><p className="mt-1 text-sm text-slate-500">{filterEmployee ? "Selected employee records are limited to your permitted team scope." : "Your attendance and leave records are private to your account."}</p></div>
        <button type="button" onClick={load} className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700"><RefreshCw className="h-4 w-4" /> Refresh</button>
      </header>
      {error && <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
      {message && <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{message}</div>}

      {canViewAttendanceSheet && <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-900">Monthly attendance sheet</h2>
            <p className="mt-1 text-xs text-slate-500">Complete employee attendance history and late/leave/absence totals.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select value={periodMode} onChange={(event) => setPeriodMode(event.target.value)} className="h-10 rounded-lg border border-slate-300 px-3 text-sm">
              <option value="month">Monthly</option>
              <option value="year">Yearly</option>
            </select>
            {["admin", "super-admin"].includes(normalizedRole) && <select value={companyFilter} onChange={(event) => { setCompanyFilter(event.target.value); setEmployeeFilter(""); }} className="h-10 rounded-lg border border-slate-300 px-3 text-sm">
              <option value="">All companies</option>
              {companies.map((company) => <option key={company._id} value={company._id}>{company.name}</option>)}
            </select>}
            {canConfigureBalances && <select value={employeeFilter} onChange={(event) => setEmployeeFilter(event.target.value)} className="h-10 max-w-52 rounded-lg border border-slate-300 px-3 text-sm">
              <option value="">All employees</option>
              {teamEmployees.map((item) => <option key={item._id} value={item._id}>{item.name}</option>)}
            </select>}
            {periodMode === "month"
              ? <input type="month" value={monthFilter} onChange={(event) => setMonthFilter(event.target.value)} className="h-10 rounded-lg border border-slate-300 px-3 text-sm" />
              : <input type="number" min="2000" max="2100" value={yearFilter} onChange={(event) => setYearFilter(event.target.value)} className="h-10 w-28 rounded-lg border border-slate-300 px-3 text-sm" />}
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[980px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr><th className="px-3 py-2">Employee</th><th className="px-3 py-2">Present</th><th className="px-3 py-2">Late</th><th className="px-3 py-2">Absent</th><th className="px-3 py-2">On leave</th><th className="px-3 py-2">Early left</th><th className="px-3 py-2">Late minutes</th><th className="px-3 py-2">History</th></tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...new Map(teamAttendance.map((row) => [String(row.employee?._id || row.employee), row])).keys()].map((employeeId) => {
                const rows = teamAttendance.filter((row) => String(row.employee?._id || row.employee) === employeeId);
                const employeeRow = rows[0]?.employee;
                const count = (status) => rows.filter((row) => row.status === status).length;
                const lateMinutes = rows.reduce((sum, row) => sum + Number(row.lateMinutes || 0), 0);
                return <tr key={employeeId}>
                  <td className="px-3 py-3 font-medium text-slate-800">{employeeRow?.name || "Employee"}</td>
                  <td className="px-3 py-3">{count("present")}</td>
                  <td className="px-3 py-3 text-amber-700">{count("late")}</td>
                  <td className="px-3 py-3 text-rose-700">{count("absent")}</td>
                  <td className="px-3 py-3 text-emerald-700">{count("on-leave")}</td>
                  <td className="px-3 py-3">{count("early-left")}</td>
                  <td className="px-3 py-3">{lateMinutes}</td>
                  <td className="px-3 py-3"><button type="button" onClick={() => setEmployeeFilter(employeeId)} className="text-xs font-semibold text-emerald-700 hover:underline">View days</button></td>
                </tr>;
              })}
              {!teamAttendance.length && <tr><td colSpan={8} className="px-3 py-8 text-center text-slate-500">No attendance records for this month.</td></tr>}
            </tbody>
          </table>
        </div>
      </section>}

      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-center gap-3"><div className="rounded-xl bg-emerald-50 p-3 text-emerald-700"><Clock3 className="h-5 w-5" /></div>
            <div><p className="font-semibold text-slate-900">Today · {workDate || todayLocal()}</p><p className="text-sm text-slate-600">{today ? `${label(today.status)} · In ${clock(today.checkInAt)} · Out ${clock(today.checkOutAt)}` : "No attendance recorded yet"}</p>
              {today?.checkInNote && <p className="text-xs text-slate-500">Check-in reason: {today.checkInNote}</p>}
              {today?.checkOutNote && <p className="text-xs text-slate-500">Check-out reason: {today.checkOutNote}</p>}
              {today?.absenceReason && <p className="text-xs text-rose-700">{today.absenceReason}</p>}
            </div>
          </div>
          <div className="flex flex-wrap items-end gap-2">
            {canCheckIn && <label className="text-xs text-slate-500">Late check-in reason if applicable<input value={checkInReason} onChange={(event) => setCheckInReason(event.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>}
            {canCheckOut && <label className="text-xs text-slate-500">Early check-out reason if applicable<input value={checkOutReason} onChange={(event) => setCheckOutReason(event.target.value)} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>}
            {canCheckIn && <button type="button" disabled={saving || loading} onClick={() => punch("in")} className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><LogIn className="h-4 w-4" /> Check in</button>}
            {canCheckOut && <button type="button" disabled={saving || loading} onClick={() => punch("out")} className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"><LogOut className="h-4 w-4" /> Check out</button>}
          </div>
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <form onSubmit={requestLeave} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Request leave</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="text-xs font-medium text-slate-600">Type<select value={leaveForm.leaveType} onChange={(event) => setLeaveForm((current) => ({ ...current, leaveType: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm">{["annual", "sick", "casual", "unpaid"].map((type) => <option key={type} value={type}>{label(type)}</option>)}</select></label>
            <label className="text-xs font-medium text-slate-600">From<input required type="date" value={leaveForm.fromDate} onChange={(event) => setLeaveForm((current) => ({ ...current, fromDate: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
            <label className="text-xs font-medium text-slate-600">To<input required type="date" value={leaveForm.toDate} onChange={(event) => setLeaveForm((current) => ({ ...current, toDate: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
          </div>
          <label className="block text-xs font-medium text-slate-600">Reason<textarea required rows={2} value={leaveForm.reason} onChange={(event) => setLeaveForm((current) => ({ ...current, reason: event.target.value }))} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
          <button disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Submit request</button>
        </form>

        <section className="rounded-2xl border border-slate-200 bg-white p-5">
          <h2 className="font-semibold text-slate-900">Leave balances · {new Date().getFullYear()}</h2>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">{balances.map((balance) => <div key={balance.leaveType} className="rounded-lg bg-slate-50 p-3 text-sm"><p className="font-semibold">{label(balance.leaveType)}</p><p className="text-slate-600">{balance.remainingDays} remaining / {balance.allocatedDays} days</p></div>)}</div>
        </section>
      </div>

      {canConfigureBalances && <form onSubmit={configureBalance} className="flex flex-wrap items-end gap-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="w-full"><h2 className="font-semibold text-slate-900">Configure employee leave balance</h2></div>
        <label className="text-xs font-medium text-slate-600">Employee<select required value={balanceForm.employeeId} onChange={(event) => setBalanceForm((current) => ({ ...current, employeeId: event.target.value }))} className="mt-1 block min-w-56 rounded-lg border border-slate-300 px-3 py-2 text-sm"><option value="">Select employee</option>{teamEmployees.map((item) => <option key={item._id} value={item._id}>{item.name} · {label(item.role)}</option>)}</select></label>
        <label className="text-xs font-medium text-slate-600">Leave type<select value={balanceForm.leaveType} onChange={(event) => setBalanceForm((current) => ({ ...current, leaveType: event.target.value }))} className="mt-1 block rounded-lg border border-slate-300 px-3 py-2 text-sm">{["annual", "sick", "casual"].map((type) => <option key={type} value={type}>{label(type)}</option>)}</select></label>
        <label className="text-xs font-medium text-slate-600">Year<input required type="number" min="2000" max="2100" value={balanceForm.year} onChange={(event) => setBalanceForm((current) => ({ ...current, year: event.target.value }))} className="mt-1 block w-28 rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
        <label className="text-xs font-medium text-slate-600">Allocated days<input required min="0" step="1" type="number" value={balanceForm.allocatedDays} onChange={(event) => setBalanceForm((current) => ({ ...current, allocatedDays: event.target.value }))} className="mt-1 block w-32 rounded-lg border border-slate-300 px-3 py-2 text-sm" /></label>
        <button disabled={saving || !balanceForm.employeeId} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Save balance</button>
      </form>}

      {pendingReviews.length > 0 && <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="font-semibold text-slate-900">Direct reports · pending leave requests</h2>
        {pendingReviews.map((request) => <article key={request._id} className="rounded-xl border border-slate-100 p-4">
          <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-semibold text-slate-800">{request.employee?.name} · {label(request.leaveType)}</p><p className="text-xs text-slate-500">{request.fromDate} – {request.toDate} · {request.days} day(s)</p><p className="mt-1 text-sm text-slate-700">{request.reason}</p></div><span className="text-xs font-semibold text-amber-700">{label(request.status)}</span></div>
          <textarea value={reviewComments[request._id] || ""} onChange={(event) => setReviewComments((current) => ({ ...current, [request._id]: event.target.value }))} rows={2} placeholder="Rejection comment required" className="mt-3 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <div className="mt-2 flex gap-2"><button disabled={saving} onClick={() => reviewLeave(request, "approve")} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">Approve</button><button disabled={saving || !reviewComments[request._id]?.trim()} onClick={() => reviewLeave(request, "reject")} className="rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 disabled:opacity-50">Reject</button></div>
        </article>)}
      </section>}

      {teamLeaveRequests.length > 0 && <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h2 className="font-semibold text-slate-900">Direct reports · leave decision history</h2>
            <p className="mt-1 text-xs text-slate-500">Month/year leave applications and manager approve/reject decisions.</p>
          </div>
          <span className="text-xs font-semibold text-slate-500">{teamLeaveRequests.length} records</span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr><th className="px-3 py-2">Employee</th><th className="px-3 py-2">Leave</th><th className="px-3 py-2">Dates</th><th className="px-3 py-2">Reason</th><th className="px-3 py-2">Decision</th><th className="px-3 py-2">Reviewed by</th><th className="px-3 py-2">Timestamp</th></tr></thead>
            <tbody className="divide-y divide-slate-100">
              {teamLeaveRequests.map((request) => <tr key={request._id}>
                <td className="px-3 py-3 font-medium text-slate-800">{request.employee?.name || "Employee"}</td>
                <td className="px-3 py-3">{label(request.leaveType)} · {request.days} day(s)</td>
                <td className="px-3 py-3">{request.fromDate} – {request.toDate}</td>
                <td className="max-w-56 px-3 py-3 text-slate-600">{request.reason}</td>
                <td className="px-3 py-3"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${request.status === "approved" ? "bg-emerald-50 text-emerald-700" : request.status === "rejected" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-700"}`}>{label(request.status)}</span>{request.reviewComment && <p className="mt-1 max-w-48 text-xs text-slate-500">{request.reviewComment}</p>}</td>
                <td className="px-3 py-3">{request.reviewedBy?.name || "—"}</td>
                <td className="px-3 py-3 text-xs text-slate-500">{request.reviewedAt ? new Date(request.reviewedAt).toLocaleString() : "Pending"}</td>
              </tr>)}
            </tbody>
          </table>
        </div>
      </section>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4 font-semibold text-slate-900">{filterEmployee ? "Selected employee attendance" : "My attendance records"}</div>
        {loading ? <p className="p-6 text-sm text-slate-500">Loading attendance…</p> : <div className="overflow-x-auto">
          <table className="w-full text-left text-sm"><thead className="bg-slate-50 text-xs uppercase text-slate-500"><tr>{filterEmployee && <th className="px-5 py-3">Employee</th>}<th className="px-5 py-3">Work date</th><th className="px-5 py-3">Status</th><th className="px-5 py-3">Check-in</th><th className="px-5 py-3">Check-out</th><th className="px-5 py-3">Reason</th></tr></thead>
            <tbody className="divide-y divide-slate-100">{records.map((item) => <tr key={item._id}>{filterEmployee && <td className="px-5 py-3 font-medium text-slate-800">{item.employee?.name || "Selected employee"}</td>}<td className="px-5 py-3 font-medium text-slate-800">{item.workDate}</td><td className="px-5 py-3">{label(item.status)}</td><td className="px-5 py-3">{clock(item.checkInAt)}</td><td className="px-5 py-3">{clock(item.checkOutAt)}</td><td className="px-5 py-3 text-slate-500">{item.checkInNote || item.checkOutNote || item.absenceReason || "—"}</td></tr>)}
              {!records.length && <tr><td colSpan={filterEmployee ? 6 : 5} className="px-5 py-8 text-center text-slate-500">No attendance records in this range.</td></tr>}
            </tbody>
          </table>
        </div>}
      </section>

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 px-5 py-4 font-semibold text-slate-900">My leave requests</div>
        {leaveRequests.filter((request) => String(request.employee?._id || request.employee || "") === String(actorId || "")).map((request) => <div key={request._id} className="border-b border-slate-100 px-5 py-3 text-sm">
          <span className="font-semibold">{label(request.leaveType)}</span> · {request.fromDate} – {request.toDate} · {label(request.status)}
          {request.reviewComment && <p className="mt-1 text-xs text-slate-600">Manager comment: {request.reviewComment}</p>}
        </div>)}
        {!leaveRequests.some((request) => String(request.employee?._id || request.employee || "") === String(actorId || "")) && <p className="p-6 text-sm text-slate-500">No leave requests yet.</p>}
      </section>
    </div>
  );
}
