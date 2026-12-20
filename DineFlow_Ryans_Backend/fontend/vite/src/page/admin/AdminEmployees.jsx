import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, Link, useLocation } from "react-router-dom";
import {
  ArrowLeft, Plus, RefreshCw, Edit2, X, Shield, Clock, } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useWorkspace } from "../../context/WorkspaceContext";
import { getEmployeeManagerOptions } from "../../utils/employeeManagers";

// Permission preview schema (read-only mirror of ROLE_RESPONSIBILITY_MATRIX.md Section 2).
// Used only to show which permissions a role grants. Not business data.
const ROLE_PERMISSIONS_PREVIEW = {
  "SUPER_ADMIN": ["All permissions (full access)"],
  "BUSINESS_OWNER": ["product.approve", "purchase.approve", "refund.approve", "campaign.approve", "product.archive", "employee.invite", "order.cancel", "finance.view", "reports.view", "audit.view", "settings.view"],
  "BRANCH_MANAGER": ["purchase.create", "purchase.approve", "inventory.adjust", "order.process", "order.cancel", "employee.invite", "directive.manage", "expense.manage"],
  "OPERATIONS_MANAGER": ["order.cancel", "shipment.assign", "ticket.assign", "ticket.close", "cod.settle"],
  "PRODUCT_MANAGER": ["product.create", "product.publish"],
  "PROCUREMENT_MANAGER": ["purchase.approve", "purchase.send", "inventory.transfer", "supplier.manage"],
  "WAREHOUSE_MANAGER": ["inventory.receive", "inventory.adjust", "inventory.transfer"],
  "WAREHOUSE_OPERATOR": ["inventory.receive", "order.process"],
  "SALES_REPRESENTATIVE": ["order.process", "customer.manage"],
  "MARKETING_MANAGER": ["campaign.create"],
  "ACCOUNTANT": ["payment.verify", "refund.approve", "refund.complete", "finance.manage", "expense.manage"],
  "CUSTOMER_SUPPORT_AGENT": ["refund.request", "ticket.assign", "ticket.close"],
  "DELIVERY_COORDINATOR": ["shipment.assign", "cod.settle"],
};

const ROLE_LABELS = {
  "admin": "SUPER_ADMIN",
  "business-owner": "BUSINESS_OWNER",
  "branch-manager": "BRANCH_MANAGER",
  "operations-manager": "OPERATIONS_MANAGER",
  "product-manager": "PRODUCT_MANAGER",
  "procurement-manager": "PROCUREMENT_MANAGER",
  "warehouse-manager": "WAREHOUSE_MANAGER",
  "warehouse-operator": "WAREHOUSE_OPERATOR",
  "sales-representative": "SALES_REPRESENTATIVE",
  "marketing-manager": "MARKETING_MANAGER",
  "accountant": "ACCOUNTANT",
  "customer-support-agent": "CUSTOMER_SUPPORT_AGENT",
  "delivery-coordinator": "DELIVERY_COORDINATOR",
};

const ALL_ROLES = [
  { value: "admin", label: "SUPER_ADMIN" },
  { value: "business-owner", label: "BUSINESS_OWNER" },
  { value: "branch-manager", label: "BRANCH_MANAGER" },
  { value: "operations-manager", label: "OPERATIONS_MANAGER" },
  { value: "product-manager", label: "PRODUCT_MANAGER" },
  { value: "procurement-manager", label: "PROCUREMENT_MANAGER" },
  { value: "warehouse-manager", label: "WAREHOUSE_MANAGER" },
  { value: "warehouse-operator", label: "WAREHOUSE_OPERATOR" },
  { value: "sales-representative", label: "SALES_REPRESENTATIVE" },
  { value: "marketing-manager", label: "MARKETING_MANAGER" },
  { value: "accountant", label: "ACCOUNTANT" },
  { value: "customer-support-agent", label: "CUSTOMER_SUPPORT_AGENT" },
  { value: "delivery-coordinator", label: "DELIVERY_COORDINATOR" },
];

const STATUSES = [
  { value: "active", label: "Active" },
  { value: "suspended", label: "Suspended" },
  { value: "deactivated", label: "Deactivated" },
];

const PERMISSION_OPTIONS = [
  "purchase.create", "purchase.approve", "purchase.send", "purchase.view",
  "inventory.view", "inventory.adjust", "inventory.receive", "inventory.transfer",
  "order.view", "order.process", "order.cancel",
  "employee.invite", "employee.manage", "employee.view",
  "finance.view", "finance.manage",
  "expense.manage", "expense.view",
  "report.view", "reports.view",
  "refund.approve", "refund.complete", "refund.pay", "refund.view",
];

const fmtRole = (r) => {
  const key = ROLE_LABELS[r];
  return key ? key.replace(/_/g, " ") : String(r).replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
};
const isProtectedEmployee = (role) => ["business-owner", "admin", "super-admin"]
  .includes(String(role || "").toLowerCase().replace(/_/g, "-"));

const statusBadge = (status) => {
  const map = { active: "bg-emerald-100 text-emerald-700", suspended: "bg-amber-100 text-amber-700", deactivated: "bg-rose-100 text-rose-700" };
  return map[status] || "bg-slate-100 text-slate-600";
};

export default function AdminEmployees() {
  const { userInfo } = useAuth();
  const { employee, permissions } = useWorkspace();
  const navigate = useNavigate();
  const location = useLocation();
  const canManage = permissions.includes("employee.manage");
  const canManageAll = canManage;
  const canManageTeam = permissions.includes("team.manage");
  const canEditEmployees = canManage || canManageTeam;
  const canInvite = permissions.includes("employee.invite");
  const actorRole = String(employee?.role || userInfo?.role || "").toLowerCase().replace(/_/g, "-");
  const isBranchManager = actorRole === "branch-manager" && !canManageAll;
  const branchOperationalRoles = new Set([
    "branch-manager",
    "operations-manager",
    "product-manager",
    "procurement-manager",
    "warehouse-manager",
    "warehouse-operator",
    "marketing-manager",
    "sales-representative",
    "accountant",
    "customer-support-agent",
    "delivery-coordinator",
  ]);
  const roleOptions = actorRole === "branch-manager"
    ? ALL_ROLES.filter((role) => branchOperationalRoles.has(role.value))
    : ALL_ROLES.filter((role) => role.value !== "admin" && (actorRole === "business-owner" || role.value !== "business-owner"));
  const inviteRoles = actorRole === "branch-manager"
    ? roleOptions
    : (actorRole === "admin" ? ALL_ROLES.filter((role) => !["admin", "business-owner"].includes(role.value)) : roleOptions);
  const [employees, setEmployees] = useState([]);
  const [companies, setCompanies] = useState([]);
  const [branches, setBranches] = useState([]);
  const [departments, setDepartments] = useState([]);
  const [warehouses, setWarehouses] = useState([]);
  const [loading, setLoading] = useState(true);
  const [refsLoading, setRefsLoading] = useState(false);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState({ role: "", search: "", status: "" });

  // Modal state
  const [modalOpen, setModalOpen] = useState(false);
  const [mode, setMode] = useState("create"); // create | edit | view-permissions
  const [modalEmployee, setModalEmployee] = useState(null);
  const [form, setForm] = useState({});
  const [formErrors, setFormErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [selectedRoles, setSelectedRoles] = useState([]);
  const [permissionOverrides, setPermissionOverrides] = useState({ allow: [], deny: [] });
  const [permissionPreview, setPermissionPreview] = useState([]);
  const [inviteNotice, setInviteNotice] = useState(null);
  const [pendingInvites, setPendingInvites] = useState([]);
  const [approvedInvites, setApprovedInvites] = useState([]);
  const managerOptions = getEmployeeManagerOptions({
    employees,
    currentEmployee: employee,
    employeeId: modalEmployee?._id,
    employeeRole: form.role,
    company: form.company,
    branch: form.branch,
  });
  const employeesWithoutManager = employees.filter((item) => {
    const role = String(item.role || "").toLowerCase().replace(/_/g, "-");
    return !["admin", "business-owner"].includes(role) && !item.reportsTo;
  });
  const mounted = useRef(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter.role) params.set("role", filter.role);
      if (filter.status) params.set("status", filter.status);
      if (filter.search) params.set("search", filter.search);
      const { data } = await API.get(`/employees?${params}`);
      const result = data?.data ?? data;
      const items = Array.isArray(result?.items) ? result.items : [];
      if (mounted.current) setEmployees(items);
    } catch (err) {
      if (!mounted.current) return;
      setError(err.response?.data?.message || err.message || "Unable to load employees");
    } finally {
      if (mounted.current) setLoading(false);
    }
  }, [filter.role, filter.search, filter.status]);

  const loadRefs = useCallback(async () => {
    setRefsLoading(true);
    try {
      const extractItems = (response) => {
        const payload = response?.data?.data ?? response?.data;
        if (Array.isArray(payload)) return payload;
        if (Array.isArray(payload?.items)) return payload.items;
        if (Array.isArray(payload?.data)) return payload.data;
        return [];
      };
      await Promise.all([
        API.get("/companies?limit=100").then((r) => setCompanies(extractItems(r))),
        API.get("/branches?limit=100").then((r) => setBranches(extractItems(r))),
        API.get("/departments?limit=100").then((r) => setDepartments(extractItems(r))),
        API.get("/regions/warehouses?limit=100").then((r) => setWarehouses(extractItems(r))),
      ]);
    } catch { /* refs optional */ } finally {
      setRefsLoading(false);
    }
  }, []);
  const loadPendingInvites = useCallback(async () => {
    if (!canInvite && actorRole !== "admin") return;
    try {
      const { data } = await API.get("/employees/invites?approvalStatus=pending");
      const result = data?.data ?? data;
      setPendingInvites(Array.isArray(result?.items) ? result.items : []);
    } catch {
      setPendingInvites([]);
    }
  }, [canInvite, actorRole]);
  const loadApprovedInvites = useCallback(async () => {
    if (actorRole !== "admin") return;
    try {
      const { data } = await API.get("/employees/invites?approvalStatus=approved&isUsed=false");
      const result = data?.data ?? data;
      setApprovedInvites(Array.isArray(result?.items) ? result.items : []);
    } catch {
      setApprovedInvites([]);
    }
  }, [actorRole]);

  useEffect(() => {
    mounted.current = true;
    const role = String(userInfo?.role || "").toLowerCase();
    if (!userInfo || role === "user" || role === "customer") {
      navigate(role === "user" || role === "customer" ? "/" : "/login");
      return;
    }
    load();
    loadPendingInvites();
    loadApprovedInvites();
    if (canManageAll) loadRefs();
    else setRefsLoading(false);
    return () => { mounted.current = false; };
  }, [userInfo, navigate, load, loadRefs, loadPendingInvites, loadApprovedInvites, canManageAll]);

  const defaultForm = () => ({
    name: "", email: "", phone: "", password: "", role: isBranchManager ? "operations-manager" : "branch-manager",
    employeeId: "", department: "", company: employee?.company || "", branch: employee?.branch || "",
    roles: [], status: "active", assignedWarehouse: "", team: "", reportsTo: "",
    basicSalary: "", currency: "BDT",
  });

  const openCreate = () => {
    setMode("create");
    setForm(defaultForm());
    setSelectedRoles([]);
    setPermissionOverrides({ allow: [], deny: [] });
    setFormErrors({});
    setModalOpen(true);
  };

  useEffect(() => {
    if (location.pathname === "/staff/employees/invite") {
      setMode("create");
      setForm(defaultForm());
      setSelectedRoles([]);
      setPermissionOverrides({ allow: [], deny: [] });
      setFormErrors({});
      setModalOpen(true);
    }
  }, [location.pathname]);

  const openEdit = (e) => {
    setMode("edit");
    setModalEmployee(e);
    const companyId = e.company && typeof e.company === "object" ? (e.company._id || e.company.id || "") : (e.company || "");
    const branchId = e.branch && typeof e.branch === "object" ? (e.branch._id || e.branch.id || "") : (e.branch || "");
    setForm({
      name: e.name || "", email: e.email || "", phone: e.phone || "", password: "",
      role: e.role || "branch-manager", employeeId: e.employeeId || "", department: e.department || "",
      team: e.team || "", reportsTo: e.reportsTo?._id || e.reportsTo || "",
      company: companyId, branch: branchId, roles: Array.isArray(e.roles) ? [...e.roles] : [],
      status: e.status || (e.isBlocked ? "deactivated" : "active"), assignedWarehouse: "",
      basicSalary: e.payrollProfile?.basicSalary ?? "",
      currency: e.payrollProfile?.currency || "BDT",
    });
    setSelectedRoles(Array.isArray(e.roles) ? [...e.roles] : []);
    setPermissionOverrides({
      allow: Array.isArray(e.permissionOverrides?.allow) ? [...e.permissionOverrides.allow] : [],
      deny: Array.isArray(e.permissionOverrides?.deny) ? [...e.permissionOverrides.deny] : [],
    });
    setFormErrors({});
    setModalOpen(true);
  };

  const openPermissions = (e) => {
    setMode("view-permissions");
    setModalEmployee(e);
    const key = ROLE_LABELS[e.role];
    setPermissionPreview(key ? ROLE_PERMISSIONS_PREVIEW[key] : ["No preview available"]);
    setModalOpen(true);
  };

  const closeModal = () => { setModalOpen(false); setModalEmployee(null); };

  const toggleRole = (role) => {
    setSelectedRoles((prev) => prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]);
  };

  const setField = (k, v) => setForm((p) => ({ ...p, [k]: v }));

  const validate = () => {
    const errs = {};
    if (!form.name) errs.name = "Name is required";
    if (!form.email) errs.email = "Email is required";
    if (!form.role) errs.role = "Role is required";
    setFormErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const save = async (e) => {
    e.preventDefault();
    if (!validate()) return;
    setSaving(true);
    try {
      const payload = {
        name: form.name, email: form.email, phone: form.phone, role: form.role,
        department: form.department || null, team: form.team || null,
        reportsTo: isBranchManager ? employee?._id : (form.reportsTo || null),
        ...(canManageAll ? {
          payrollProfile: {
            basicSalary: Number(form.basicSalary || 0),
            currency: form.currency || "BDT",
            allowances: modalEmployee?.payrollProfile?.allowances || [],
            deductions: modalEmployee?.payrollProfile?.deductions || [],
          },
        } : {}),
        ...(isBranchManager ? {} : {
          employeeId: form.employeeId || null,
          company: form.company || null,
          branch: form.branch || null,
          roles: selectedRoles,
          status: form.status,
          permissionOverrides,
        }),
      };
      if (mode === "edit") {
        await API.put(`/employees/${modalEmployee._id}`, payload);
      } else {
        const response = await API.post("/employees/invite", payload);
        const result = response.data?.data;
        setInviteNotice({
          email: form.email,
          emailSent: result?.emailSent === true,
          acceptUrl: result?.acceptUrl || "",
          approvalStatus: result?.approvalStatus || "approved",
        });
      }
      closeModal();
      await load();
    } catch (err) {
      const msg = err.response?.data?.message || err.message || "Save failed";
      setFormErrors((p) => ({ ...p, _server: msg }));
    } finally {
      setSaving(false);
    }
  };

  const setStatus = async (id, status) => {
    if (!window.confirm(`Set employee status to ${status}?`)) return;
    try {
      await API.patch(`/employees/${id}/status`, { status });
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to update status");
    }
  };

  const toggleRoleChip = (r) => toggleRole(r);

  const acceptLinkFor = (invite) => {
    const clientUrl = String(import.meta.env.VITE_CLIENT_URL || window.location.origin).replace(/\/+$/, "");
    return `${clientUrl}/auth/accept-invite?token=${invite.token}`;
  };

  const copyAcceptLink = async (acceptUrl) => {
    try {
      await navigator.clipboard.writeText(acceptUrl);
      setInviteNotice({ email: "", emailSent: false, acceptUrl, approvalStatus: "link-copied" });
    } catch {
      setInviteNotice({ email: "", emailSent: false, acceptUrl, approvalStatus: "copy-failed" });
    }
  };

  const approvePendingInvite = async (id) => {
    try {
      const { data } = await API.post(`/employees/invites/${id}/approve`);
      const result = data?.data ?? data;
      setInviteNotice({
        email: result?.invite?.email || "",
        emailSent: result?.emailSent === true,
        acceptUrl: result?.acceptUrl || "",
        approvalStatus: "approved",
      });
      await loadPendingInvites();
      await loadApprovedInvites();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to approve invitation");
    }
  };

  const rejectPendingInvite = async (id) => {
    const reason = window.prompt("Rejection reason (optional)") || "";
    try {
      await API.post(`/employees/invites/${id}/reject`, { reason });
      await loadPendingInvites();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to reject invitation");
    }
  };

  const togglePermissionDeny = (permission) => {
    setPermissionOverrides((current) => {
      const deny = current.deny.includes(permission)
        ? current.deny.filter((item) => item !== permission)
        : [...current.deny, permission];
      return {
        allow: current.allow.filter((item) => item !== permission),
        deny,
      };
    });
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-slate-600">Loading employees...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Employee Management</h1>
          </div>
          {canInvite && (
            <button
              onClick={openCreate}
              disabled={refsLoading}
              className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-60 flex items-center gap-2"
            >
              <Plus className="h-4 w-4" /> Invite Employee
            </button>
          )}
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
        {inviteNotice && (
          <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
            {inviteNotice.approvalStatus === "link-copied"
              ? "Acceptance link copied."
              : inviteNotice.approvalStatus === "copy-failed"
              ? <>Copy failed. Use this link: <a className="break-all font-medium underline" href={inviteNotice.acceptUrl}>{inviteNotice.acceptUrl}</a></>
              : inviteNotice.approvalStatus === "pending"
              ? <>Invitation for {inviteNotice.email} is pending Admin approval.</>
              : inviteNotice.emailSent
              ? `Invitation email sent to ${inviteNotice.email}.`
              : <>Email was not sent to {inviteNotice.email}. Share this local invitation link instead: <a className="break-all font-medium underline" href={inviteNotice.acceptUrl}>{inviteNotice.acceptUrl}</a></>}
          </div>
        )}
        {(actorRole === "admin" || actorRole === "branch-manager") && pendingInvites.length > 0 && (
          <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-4">
            <h2 className="mb-3 text-sm font-bold text-amber-900">
              {actorRole === "admin" ? "Pending employee invitations" : "Your invitations awaiting Admin approval"}
            </h2>
            <div className="space-y-2">
              {pendingInvites.map((invite) => (
                <div key={invite._id} className="flex flex-col gap-3 rounded-lg border border-amber-200 bg-white px-4 py-3 sm:flex-row sm:items-center sm:justify-between">
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{invite.email}</p>
                    <p className="text-xs text-slate-500">{fmtRole(invite.role)} · {invite.branch?.name || "Assigned branch"}</p>
                  </div>
                  {actorRole === "admin" ? (
                    <div className="flex gap-2">
                      <button type="button" onClick={() => approvePendingInvite(invite._id)} className="rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700">Approve</button>
                      <button type="button" onClick={() => rejectPendingInvite(invite._id)} className="rounded-lg border border-rose-300 px-3 py-2 text-xs font-semibold text-rose-700 hover:bg-rose-50">Reject</button>
                    </div>
                  ) : (
                    <span className="w-fit rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-800">Pending Admin approval</span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
        {actorRole === "admin" && approvedInvites.length > 0 && (
          <div className="mb-6 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
            <h2 className="mb-3 text-sm font-bold text-emerald-900">Approved invitations awaiting acceptance</h2>
            <div className="space-y-2">
              {approvedInvites.map((invite) => {
                const acceptUrl = acceptLinkFor(invite);
                return (
                  <div key={invite._id} className="flex flex-col gap-3 rounded-lg border border-emerald-200 bg-white px-4 py-3">
                    <div>
                      <p className="text-sm font-semibold text-slate-900">{invite.email}</p>
                      <p className="text-xs text-slate-500">{fmtRole(invite.role)} · {invite.branch?.name || "Assigned branch"}</p>
                    </div>
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
                      <a href={acceptUrl} target="_blank" rel="noreferrer" className="rounded-lg border border-emerald-300 px-3 py-2 text-center text-xs font-semibold text-emerald-700 hover:bg-emerald-50">Open acceptance link</a>
                      <button type="button" onClick={() => copyAcceptLink(acceptUrl)} className="rounded-lg border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50">Copy link</button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div className="grid gap-4 sm:grid-cols-3 mb-6">
          <select className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" value={filter.role} onChange={(e) => setFilter((p) => ({ ...p, role: e.target.value }))}>
            <option value="">All Roles</option>
            {inviteRoles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
          <select className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" value={filter.status} onChange={(e) => setFilter((p) => ({ ...p, status: e.target.value }))}>
            <option value="">All Status</option>
            {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
          <input className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" placeholder="Search name/email/ID" value={filter.search} onChange={(e) => setFilter((p) => ({ ...p, search: e.target.value }))} />
        </div>

        {employeesWithoutManager.length > 0 && (
          <div role="alert" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            <p className="font-semibold">{employeesWithoutManager.length} employee{employeesWithoutManager.length === 1 ? "" : "s"} have no manager assigned.</p>
            <p className="mt-1 text-amber-800">Set each reporting manager manually in Edit Employee; no hierarchy backfill has been run.</p>
          </div>
        )}

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Name</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Email</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Primary Role</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Additional Roles</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Branch / Dept</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Monthly Salary</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Status</th>
                {canEditEmployees && <th className="px-5 py-3 text-slate-500 font-semibold" style={{ width: "220px" }}>Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {employees.length === 0 ? (
                <tr><td colSpan={canEditEmployees ? 7 : 6} className="px-5 py-12 text-center text-slate-500">No employees found in your accessible scope.</td></tr>
              ) : (
                employees.map((e) => {
                  const addl = Array.isArray(e.roles) ? e.roles.filter((r) => r !== e.role) : [];
                  const branchId = e.branch?._id || e.branch;
                  const branchName = e.branch?.name || branches.find((b) => String(b._id) === String(branchId))?.name;
                  return (
                    <tr key={e._id} className="group hover:bg-slate-50">
                      <td className="px-5 py-3">
                        <div className="font-semibold text-slate-900">{e.name || "—"}</div>
                        <div className="text-xs text-slate-500">{e.employeeId || ""}</div>
                        {!e.reportsTo && !isProtectedEmployee(e.role) && <div className="mt-1 text-xs font-semibold text-amber-700">Manager unassigned</div>}
                      </td>
                      <td className="px-5 py-3 text-slate-600">{e.email || "—"}</td>
                      <td className="px-5 py-3 text-slate-600 capitalize">{fmtRole(e.role)}</td>
                      <td className="px-5 py-3 text-slate-600">
                        {addl.length ? addl.map((r) => <span key={r} className="inline-block mb-1 px-2 py-0.5 rounded bg-slate-100 text-[10px] text-slate-600 capitalize">{fmtRole(r)}</span>) : <span className="text-[10px] text-slate-400">—</span>}
                      </td>
                      <td className="px-5 py-3 text-slate-600">
                        {branchName || e.department || "—"}
                        {branchName && e.department && <div className="text-xs text-slate-400">{e.department}</div>}
                      </td>
                      <td className="px-5 py-3">
                        {Number(e.payrollProfile?.basicSalary || 0) > 0
                          ? <span className="font-semibold text-slate-900">{e.payrollProfile?.currency || "BDT"} {Number(e.payrollProfile.basicSalary).toLocaleString()}</span>
                          : <span className="text-xs font-semibold text-amber-700">Not set</span>}
                      </td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${statusBadge(e.status || (e.isBlocked ? "deactivated" : "active"))}`}>
                          {e.status || (e.isBlocked ? "Deactivated" : "Active")}
                        </span>
                      </td>
                      {canEditEmployees && <td className="px-5 py-3">
                        <div className="flex items-center gap-1.5">
                          {!isProtectedEmployee(e.role) && (!isBranchManager || String(e.reportsTo?._id || e.reportsTo || "") === String(employee?._id || "")) && (
                            <button onClick={() => openEdit(e)} className="p-1.5 text-slate-400 hover:text-emerald-600 hover:bg-emerald-50 rounded-lg transition" title="Edit">
                              <Edit2 className="w-4 h-4" />
                            </button>
                          )}
                          <button onClick={() => openPermissions(e)} className="p-1.5 text-slate-400 hover:text-blue-600 hover:bg-blue-50 rounded-lg transition" title="View permissions">
                            <Shield className="w-4 h-4" />
                          </button>
                          {!isProtectedEmployee(e.role) && (
                            <button
                              onClick={() => setStatus(e._id, e.status === "active" ? "suspended" : "active")}
                              className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition" title="Toggle status"
                            >
                              <Clock className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Modal */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={closeModal} />
            <div className="relative w-full max-w-2xl mx-auto p-4 sm:p-6 max-h-[90vh] overflow-y-auto">
              <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 sm:p-8">
                <div className="flex items-center justify-between mb-4">
                  <h2 className="text-lg font-bold text-slate-900">
                    {mode === "create" ? "Invite New Employee" : mode === "edit" ? "Edit Employee" : "Role Permissions"}
                  </h2>
                  <button onClick={closeModal} className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100">
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {mode === "view-permissions" && modalEmployee && (
                  <>
                    <div className="mb-4">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Employee</label>
                      <p className="text-sm text-slate-900">{modalEmployee.name}</p>
                      <p className="text-xs text-slate-500">{modalEmployee.email} · {fmtRole(modalEmployee.role)}</p>
                    </div>
                    <div className="mb-4">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Granted Permissions (read-only)</label>
                      <div className="grid gap-2 sm:grid-cols-2">
                        {permissionPreview.map((p) => (
                          <div key={p} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                            <span className="text-[10px] font-semibold text-emerald-600 uppercase tracking-wider">Granted</span>
                            <p className="mt-1 text-slate-700">{p}</p>
                          </div>
                        ))}
                      </div>
                    </div>
                    <div className="pt-4 flex justify-end">
                      <button onClick={closeModal} className="px-4 py-2.5 rounded-lg text-sm text-slate-600 hover:bg-slate-100">Done</button>
                    </div>
                  </>
                )}

                {(mode === "create" || mode === "edit") && (
                  <form onSubmit={save} className="grid gap-4 sm:grid-cols-2">
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Full Name <span className="text-rose-500">*</span></label>
                      <input type="text" value={form.name} onChange={(e) => setField("name", e.target.value)} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" placeholder="Full name" />
                      {formErrors.name && <p className="mt-1 text-xs text-rose-600">{formErrors.name}</p>}
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Email <span className="text-rose-500">*</span></label>
                      <input type="email" value={form.email} onChange={(e) => setField("email", e.target.value)} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" />
                      {formErrors.email && <p className="mt-1 text-xs text-rose-600">{formErrors.email}</p>}
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Primary Role <span className="text-rose-500">*</span></label>
                      <select value={form.role} onChange={(e) => { setField("role", e.target.value); }} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500">
                        {inviteRoles.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
                      </select>
                      {formErrors.role && <p className="mt-1 text-xs text-rose-600">{formErrors.role}</p>}
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Employee ID</label>
                      <input type="text" value={form.employeeId} onChange={(e) => setField("employeeId", e.target.value)} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" placeholder="Optional" />
                    </div>
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Department</label>
                      <input type="text" value={form.department} onChange={(e) => setField("department", e.target.value)} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" placeholder="Optional" />
                    </div>
                    {canManageAll && <div className="col-span-2 sm:col-span-1">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Company</label>
                      <select value={form.company || ""} onChange={(e) => { setField("company", e.target.value); setField("branch", ""); }} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500">
                        <option value="">Select company</option>
                        {companies.map((c) => <option key={c._id} value={c._id}>{c.name}</option>)}
                      </select>
                    </div>}
                    {canManageAll && <div className="col-span-2 sm:col-span-1">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Branch</label>
                      <select value={form.branch || ""} onChange={(e) => setField("branch", e.target.value)} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500">
                        <option value="">Select branch</option>
                        {branches
                          .filter((b) => !form.company || String(b.company?._id || b.company || "") === String(form.company))
                          .map((b) => <option key={b._id} value={b._id}>{b.name}</option>)}
                      </select>
                    </div>}
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Team</label>
                      <input type="text" value={form.team || ""} onChange={(e) => setField("team", e.target.value)} maxLength={80} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" placeholder="Role-based default" />
                    </div>
                    {canManageAll && <div className="col-span-2 sm:col-span-1">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Monthly basic salary</label>
                      <div className="flex gap-2">
                        <select value={form.currency || "BDT"} onChange={(e) => setField("currency", e.target.value)} className="h-10 w-24 rounded-lg border border-slate-300 bg-white px-2 text-sm">
                          <option value="BDT">BDT</option>
                        </select>
                        <input type="number" min="0" step="1" value={form.basicSalary ?? ""} onChange={(e) => setField("basicSalary", e.target.value)} className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm" placeholder="0" />
                      </div>
                    </div>}
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Reports To</label>
                      <select value={isBranchManager ? (employee?._id || "") : (form.reportsTo || "")} disabled={isBranchManager} onChange={(e) => setField("reportsTo", e.target.value)} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500">
                        <option value="">No manager selected</option>
                        {managerOptions.map((candidate) => <option key={candidate._id} value={candidate._id}>{candidate.name} · {fmtRole(candidate.role)}</option>)}
                      </select>
                      {isBranchManager && <p className="mt-1 text-xs text-slate-500">This employee will report directly to you.</p>}
                    </div>
                    <div className="col-span-2">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Additional Roles</label>
                      <p className="text-xs text-slate-500 mb-2">Roles granted in addition to the primary role. Union of permissions applies.</p>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {inviteRoles.map((r) => (
                          <button
                            key={r.value}
                            type="button"
                            onClick={() => toggleRoleChip(r.value)}
                            className={`rounded-lg border px-3 py-2 text-xs text-left transition ${selectedRoles.includes(r.value) ? "bg-emerald-100 border-emerald-500 text-emerald-700 font-semibold" : "bg-white border-slate-200 text-slate-600 hover:border-emerald-300"}`}
                          >
                            {r.label}
                          </button>
                        ))}
                      </div>
                      <div className="mt-2 text-xs text-slate-500">Selected: {selectedRoles.length ? selectedRoles.map((r) => fmtRole(r)).join(", ") : "none"}</div>
                    </div>
                    {mode === "edit" && (
                      <div className="col-span-2">
                        <label className="block text-xs font-semibold text-slate-600 mb-1">Individual Permission Restrictions</label>
                        <p className="text-xs text-slate-500 mb-2">
                          Tick a permission to deny it for this employee only. Role grants for all other employees remain unchanged.
                        </p>
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
                          {PERMISSION_OPTIONS.map((permission) => (
                            <label key={permission} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs ${permissionOverrides.deny.includes(permission) ? "border-rose-300 bg-rose-50 text-rose-700" : "border-slate-200 text-slate-600"}`}>
                              <input
                                type="checkbox"
                                checked={permissionOverrides.deny.includes(permission)}
                                onChange={() => togglePermissionDeny(permission)}
                                className="rounded text-rose-600 focus:ring-rose-500"
                              />
                              {permission}
                            </label>
                          ))}
                        </div>
                        <div className="mt-2 text-xs text-slate-500">
                          Denied for this employee: {permissionOverrides.deny.length ? permissionOverrides.deny.join(", ") : "none"}
                        </div>
                      </div>
                    )}
                    <div className="col-span-2 sm:col-span-1">
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Status</label>
                      <select value={form.status} onChange={(e) => setField("status", e.target.value)} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500">
                        {STATUSES.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                      </select>
                    </div>
                    <div className="col-span-2 pt-4 flex justify-end gap-2">
                      <button type="button" onClick={closeModal} className="px-4 py-2.5 rounded-lg text-sm text-slate-600 hover:bg-slate-100">Cancel</button>
                      <button type="submit" disabled={saving} className="px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60">
                        {saving ? "Saving…" : mode === "create" ? "Send Invite" : "Save Changes"}
                      </button>
                    </div>
                  </form>
                )}

                {formErrors._server && (
                  <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{formErrors._server}</div>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
