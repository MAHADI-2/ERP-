import { useEffect, useState } from "react";
import { Outlet, useNavigate, Link } from "react-router-dom";
import { useAuth } from "../context/AuthContext";
import { useWorkspace } from "../context/WorkspaceContext";
import {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Users,
  Settings,
  Menu,
  X,
  ChevronRight,
  UserCircle,
  Building,
  Truck,
  CreditCard,
  Shield,
  Building2,
  Warehouse,
  MapPin,
  Clock3,
  BookOpenCheck,
} from "lucide-react";
import AdminChatWidget from "./AdminChatWidget";

const ICONS = {
  LayoutDashboard,
  Package,
  ShoppingBag,
  Users,
  Settings,
  Building,
  Truck,
  CreditCard,
  Shield,
  Building2,
  Warehouse,
  MapPin,
  Clock3,
  BookOpenCheck,
};
const resolveIcon = (name) => ICONS[name] || Package;
const normalizeRole = (role) =>
  String(role || "").trim().toLowerCase().replace(/[_\s]+/g, "-");
const isAdminRole = (role) => ["admin", "super-admin"].includes(normalizeRole(role));

const MENU_ITEMS = [
  { label: "Dashboard", route: "/admin", icon: "LayoutDashboard", permission: "reports.view" },
  { label: "Products", route: "/admin/products", icon: "Package", permission: "product.view" },
  { label: "Orders", route: "/admin/orders", icon: "ShoppingBag", permission: "order.view" },
  { label: "Inventory", route: "/admin/inventory", icon: "Building", permission: "inventory.view" },
  { label: "Employees", route: "/admin/employees", icon: "Users", permission: "employee.view" },
  { label: "Companies", route: "/admin/companies", icon: "Building", permission: "employee.manage" },
  { label: "Branches", route: "/admin/branches", icon: "Building2", permission: "employee.manage" },
  { label: "Warehouses", route: "/admin/warehouses", icon: "Warehouse", permission: "employee.manage" },
  { label: "Departments", route: "/admin/departments", icon: "Building", permission: "employee.manage" },
  { label: "Regions", route: "/admin/regions", icon: "MapPin", permission: "employee.manage" },
  { label: "Shipments", route: "/admin/shipments", icon: "Truck", permission: "shipment.view" },
  { label: "Finance", route: "/admin/finance", icon: "CreditCard", permission: "finance.view", section: "Finance" },
  { label: "Chart of Accounts", route: "/admin/chart-of-accounts", icon: "BookOpenCheck", permission: "finance.view", section: "Finance" },
  { label: "Journal Entries", route: "/admin/journal-entries", icon: "BookOpenCheck", permission: "finance.manage", section: "Finance" },
  { label: "Attendance", route: "/admin/attendance", icon: "Clock3", permission: "employee.view", section: "HR" },
  { label: "Payroll", route: "/admin/payroll", icon: "CreditCard", permission: "finance.view", section: "HR" },
  { label: "Settings", route: "/admin/settings", icon: "Settings", permission: "settings.view" },
];

export default function AdminLayout() {
  const { userInfo, logout } = useAuth();
  const { workspace, permissions, loading } = useWorkspace();
  const navigate = useNavigate();
  const [sidebarOpen, setSidebarOpen] = useState(() => (
    typeof window === "undefined" ? false : window.innerWidth >= 1024
  ));
  const [accountOpen, setAccountOpen] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (!userInfo) {
      navigate("/login");
      return;
    }
    const role = normalizeRole(userInfo.role);
    if (role === "user" || role === "customer") navigate("/", { replace: true });
  }, [userInfo, loading, navigate]);

  useEffect(() => {
    if (loading || !userInfo) return;
    const role = normalizeRole(userInfo.role);
    if (role === "user" || role === "customer") return;
    const hasAny = MENU_ITEMS.some((item) => permissions.includes(item.permission));
    if (!hasAny && !isAdminRole(role)) {
      const staffRoute = permissions.includes("reports.view")
        ? "/staff/dashboard"
        : workspace?.menu?.find((item) => item.route)?.route || "/staff/403";
      navigate(staffRoute, { replace: true });
    }
  }, [loading, userInfo, permissions, workspace, navigate]);

  const role = normalizeRole(userInfo?.role);
  const perms = permissions || [];
  const menu = MENU_ITEMS.filter((item) => perms.includes(item.permission));

  const isActive = (route) => {
    const p = window.location.pathname;
    if (route === "/admin") return p === "/admin" || p === "/admin/dashboard";
    return p === route || p.startsWith(route + "/");
  };

  const doLogout = () => {
    logout();
    setSidebarOpen(false);
    setAccountOpen(false);
    navigate("/login");
  };

  if (loading) return <div className="flex h-screen items-center justify-center text-slate-500">Loading workspace…</div>;
  if (!userInfo) return <div className="flex h-screen items-center justify-center text-slate-500">Authentication required.</div>;

  return (
    <div className="flex h-screen overflow-hidden bg-[#f8fafc]">
      {/* Sidebar */}
      <aside
        className={`fixed left-0 top-0 h-full border-r border-slate-200 bg-white z-40 w-64 flex flex-col ${sidebarOpen ? "translate-x-0" : "-translate-x-full"} transition-transform duration-300 lg:relative lg:translate-x-0 lg:w-64 lg:static lg:border-r lg:h-auto lg:flex-none`}
      >
        <div className="flex items-center justify-between h-16 px-5 border-b border-slate-200 bg-white shrink-0">
          <Link to="/admin" className="flex items-center gap-2.5" title="DineFlow Admin">
            <LayoutDashboard className="w-6 h-6 text-emerald-600" />
            <span className="font-bold text-xl tracking-tight text-slate-900">
              DineFlow<span className="text-emerald-600">ERP</span>
            </span>
          </Link>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden p-2 text-slate-500 hover:text-slate-900 rounded-md hover:bg-slate-100 transition" aria-label="Close sidebar">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 overflow-y-auto p-3 space-y-1 shrink-0">
          <div className="px-4 text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Navigation</div>
          {menu.length === 0 ? (
            <div className="px-4 py-3 text-xs text-slate-400 text-center">No accessible modules</div>
          ) : (
            menu.map((item, index) => {
              const Icon = resolveIcon(item.icon);
              const active = isActive(item.route);
              return (
                <div key={item.route}>
                  {item.section && menu[index - 1]?.section !== item.section && (
                    <div className="px-4 pt-4 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">{item.section}</div>
                  )}
                  <Link
                    to={item.route}
                    onClick={() => setSidebarOpen(false)}
                    className={`flex items-center gap-3 px-4 py-2.5 rounded-xl text-sm font-medium transition ${
                      active
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200 border"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 border-transparent"
                    }`}
                  >
                    <Icon className="w-5 h-5 shrink-0" />
                    {item.label}
                  </Link>
                </div>
              );
            })
          )}
        </div>
        <div className="p-4 border-t border-slate-200 bg-white shrink-0">
          <div className="px-4 text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">Account</div>
          <button
            onClick={() => setAccountOpen(true)}
            className="flex w-full items-center gap-3 px-4 py-3 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
          >
            <UserCircle className="w-5 h-5 shrink-0" />
            <span>{userInfo?.name || "Admin"}</span>
            <ChevronRight className="w-4 h-4 ml-auto text-slate-400 shrink-0" />
          </button>
        </div>
      </aside>

      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 bg-black/40 z-30" onClick={() => setSidebarOpen(false)} />
      )}

      <div className="flex-1 flex flex-col overflow-hidden relative lg:ml-0">
        {/* Topbar */}
        <header className="sticky top-0 z-20 flex min-w-0 items-center justify-between px-3 py-3 sm:px-5 sm:py-3.5 border-b border-slate-200 bg-white text-slate-900 shadow-sm shrink-0">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebarOpen((o) => !o)} className="lg:hidden p-2 text-slate-600 hover:bg-slate-100 rounded-md transition" aria-label="Open sidebar">
              <Menu className="w-5 h-5" />
            </button>
            <Link to="/admin" className="flex items-center gap-1.5">
              <LayoutDashboard className="w-5 h-5 text-emerald-600 shrink-0" />
              <span className="font-bold text-sm tracking-tight">DineFlow<span className="text-emerald-600">ERP</span></span>
            </Link>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-left hidden sm:block">
              <p className="text-xs font-medium text-slate-900">{userInfo?.name || "Admin"}</p>
              <p className="text-[10px] text-slate-500 uppercase">{role.charAt(0).toUpperCase() + role.slice(1)}</p>
            </div>
          </div>
        </header>

        <main className="flex-1 min-w-0 overflow-y-auto bg-[#f8fafc] p-2 sm:p-4 lg:p-7">
          <Outlet />
        </main>
      </div>

      {/* Account dropdown */}
      <div className="fixed inset-0 z-50 hidden" style={{ display: accountOpen ? "block" : "none" }}>
        <div className="absolute inset-0 bg-black/40" onClick={() => setAccountOpen(false)} />
        <div className="absolute right-0 top-16 w-48 bg-white border border-slate-200 rounded-xl shadow-xl py-2">
          <div className="px-4 py-3 border-b border-slate-100">
            <p className="text-sm font-bold text-slate-900">{userInfo?.name || "Admin"}</p>
            <p className="text-xs text-slate-500">{role}</p>
          </div>
          <AdminChatWidget />
          <Link to="/admin/settings" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-sm text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"><Settings className="w-4 h-4" /> Settings</Link>
          <div className="h-px bg-slate-100 my-1"></div>
          <button onClick={doLogout} className="flex w-full items-center gap-2 px-4 py-2.5 text-sm font-medium text-rose-600 hover:bg-rose-50"><Shield className="w-4 h-4" /> Sign out</button>
        </div>
      </div>
    </div>
  );
}
