import { useEffect, useState, useCallback, useMemo, useRef } from "react";
import { Outlet, useLocation, useNavigate, Link } from "react-router-dom";
import {
  LayoutDashboard, Building, Building2, Warehouse, List, Users, Shield, Settings,
    Tag, Package, ShoppingCart, ShoppingBag, Truck, CreditCard, RotateCcw,
  Banknote, Mail, Phone, User, Receipt, Ticket,   UserCircle, Headphones, Megaphone,
  FileText, Activity, BarChart, GitBranch, Sliders, ClipboardList, Box, MapPin,
  Target, Lock, Book, Barcode, Share2, LogOut, Bell, Search, Menu, X, ChevronRight,
  Clock3, Home, MessageCircle,
} from "lucide-react";
import API from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useWorkspace } from "../context/WorkspaceContext";
import AdminChatWidget from "./AdminChatWidget";

const ICONS = {
  LayoutDashboard, Building, Building2, Warehouse, List, Users, Shield, Settings,
    Tag, Package, ShoppingCart, ShoppingBag, Truck, CreditCard, RotateCcw,
  Banknote, Mail, Phone, User, Receipt, Ticket, UserCircle, Headphones, Megaphone,
  FileText, Activity, BarChart, GitBranch, Sliders, ClipboardList, Box, MapPin,
  Target, Lock, Book, Barcode, Share2,
  Clock3, Home, MessageCircle,
};
const resolveIcon = (name) => ICONS[name] || Package;

const StaffLayout = () => {
  const { workspace, menu, employee, permissions, homeRoute, isStaff, loading, error: workspaceError, refetchWorkspace, logout } = useWorkspace();
  const { userInfo, logout: authLogout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [sidebarOpen, setSidebarOpen] = useState(() => (
    typeof window === "undefined" ? false : window.innerWidth >= 1024
  ));
  const [accountOpen, setAccountOpen] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [notifLoading, setNotifLoading] = useState(false);
  const [pendingQaCount, setPendingQaCount] = useState(0);
  const [searchText, setSearchText] = useState("");
  const [notifPulse, setNotifPulse] = useState(false);
  const sseRef = useRef(null);
  const pollRef = useRef(null);

  const matchRoute = (route) => {
    if (!route) return false;
    const p = location.pathname;
    if (p === route) return true;
    if (route === "/staff/dashboard") return p.startsWith("/staff/dashboard/");
    return p.startsWith(route + "/");
  };

  // Longest-prefix matching so a child route (e.g. /staff/orders/create)
  // activates only its own menu item, not its parent (e.g. /staff/orders).
  const activeRoute = useMemo(() => {
    let best = null;
    let bestLen = -1;
    for (const item of menu) {
      if (matchRoute(item.route)) {
        const len = item.route.length;
        if (len > bestLen) {
          best = item.route;
          bestLen = len;
        }
      }
    }
    return best;
  }, [menu, location.pathname]);

  const isActive = (route) => route === activeRoute;

  const doLogout = () => {
    authLogout();
    setSidebarOpen(false);
    setAccountOpen(false);
    navigate("/", { replace: true });
  };

  const loadNotifications = useCallback(async () => {
    setNotifLoading(true);
    try {
      const res = await API.get("/notifications?limit=20");
      const arr = Array.isArray(res.data?.data) ? res.data.data : Array.isArray(res.data) ? res.data : [];
      setNotifications(arr);
    } catch {
      setNotifications([]);
    } finally {
      setNotifLoading(false);
    }
  }, []);

  const loadPendingQaCount = useCallback(async () => {
    const hasQaPerm = permissions && (permissions.includes("qa.answer") || permissions.includes("qa.moderate"));
    if (!hasQaPerm) { setPendingQaCount(0); return; }
    try {
      const res = await API.get("/questions/admin/all?status=pending&limit=1");
      setPendingQaCount(res.data?.pendingCount || 0);
    } catch {
      setPendingQaCount(0);
    }
  }, [permissions]);

  useEffect(() => {
    if (userInfo && isStaff) loadNotifications();
  }, [userInfo, isStaff, loadNotifications]);

  useEffect(() => {
    if (userInfo && isStaff) loadPendingQaCount();
  }, [userInfo, isStaff, loadPendingQaCount]);

  /* ──────────────── SSE real-time notifications ──────────────── */
  const baseUrl = import.meta.env.VITE_API_BASE_URL || "";
  const wsBase = baseUrl.replace(/\/api\/v1.*$/, "");

  useEffect(() => {
    if (!userInfo || !isStaff) return;
    const token = userInfo.token || "";
    const sseUrl = `${wsBase}/api/v1/notifications/stream?token=${encodeURIComponent(token)}`;

    let eventSource;
    let polling = false;

    const startSSE = () => {
      eventSource = new EventSource(sseUrl);
      eventSource.onopen = () => {
        polling = false;
        if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
      };
      eventSource.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data.event === "connected") return;
          if (data.type === "notification") {
            handleNotificationEvent(data);
          }
        } catch { /* ignore malformed SSE data */ }
      };
      eventSource.onerror = () => {
        eventSource.close();
        eventSource = null;
        if (!polling) startPolling();
      };
      sseRef.current = eventSource;
    };

    const startPolling = () => {
      polling = true;
      loadNotifications();
      pollRef.current = setInterval(loadNotifications, 30000);
    };

    const stopPolling = () => {
      polling = false;
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    };

    const handleNotificationEvent = (data) => {
      const n = {
        _id: data.id,
        message: data.message || data.title || "Notification",
        title: data.title || "",
        read: false,
        createdAt: data.createdAt || new Date().toISOString(),
        url: data.link || "",
        relatedId: data.relatedId || null,
        relatedModel: data.relatedModel || null,
      };
      setNotifications((current) => [n, ...current].slice(0, 50));
      setNotifPulse(true);
      setTimeout(() => setNotifPulse(false), 400);

      // Silent data refresh when on a related page
      const link = data.link || "";
      const p = location.pathname;
      const isRelated =
        (link && (p === link || p.startsWith(link + "/"))) ||
        (data.relatedModel === "Order" && (p === "/staff/orders" || p.startsWith("/staff/orders/"))) ||
        (data.relatedModel === "EmployeeTask" && (p === "/staff/tasks" || p.startsWith("/staff/tasks/") || p === "/staff/my-work")) ||
        (data.relatedModel === "SupportTicket" && p === "/staff/support-tickets") ||
        (data.type === "stock" && (p === "/staff/inventory" || p.startsWith("/staff/inventory/")));
      if (isRelated) {
        loadNotifications();
        // Dispatch a custom event so child components can refresh their own data
        window.dispatchEvent(new CustomEvent("notif:update", { detail: { type: data.type, id: data.id, relatedModel: data.relatedModel } }));
      }
    };

    startSSE();

    return () => {
      stopPolling();
      if (eventSource) eventSource.close();
      sseRef.current = null;
    };
  }, [userInfo, isStaff, loadNotifications, location.pathname, wsBase]);

  /* Clean up SSE on logout */
  useEffect(() => {
    const handleLogout = () => {
      if (sseRef.current) { sseRef.current.close(); sseRef.current = null; }
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    };
    window.addEventListener("auth:logout", handleLogout);
    return () => window.removeEventListener("auth:logout", handleLogout);
  }, []);

  if (loading) {
    return <div className="flex h-screen items-center justify-center bg-slate-50 text-slate-500">Loading workspace…</div>;
  }

  const markRead = async (id) => {
    try { await API.patch(`/notifications/${id}/read`); } catch {}
    setNotifications(notifications.map((n) => (n._id === id ? { ...n, read: true } : n)));
  };

  const unreadCount = notifications.filter((n) => !n.read).length;

  const submitSearch = (event) => {
    event.preventDefault();
    const query = searchText.trim().toLowerCase();
    if (!query) return;
    if (query.includes("customer")) navigate("/staff/customers");
    else if (query.includes("product") || query.includes("catalog")) navigate("/staff/products");
    else if (query.includes("stock") || query.includes("inventory")) navigate("/staff/inventory");
    else if (query.includes("employee") || query.includes("staff")) navigate("/staff/employees");
    else if (query.includes("shipment") || query.includes("courier")) navigate("/staff/shipments");
    else navigate("/staff/orders");
  };

  if (!isStaff && userInfo) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-slate-50 text-slate-700">
        <div className="rounded-2xl border border-slate-200 bg-white p-8 shadow-sm text-center max-w-md mx-auto">
          <Shield className="mx-auto h-10 w-10 text-rose-500 mb-3" />
          <h2 className="text-lg font-bold text-slate-900 mb-1">Staff portal access only</h2>
          <p className="text-sm text-slate-500 mb-6">Customer accounts cannot open /staff. Please log in with an employee account.</p>
          <Link to="/login?tab=staff" className="px-4 py-2 bg-[#0b132b] text-white rounded-xl text-sm font-medium hover:bg-[#111827]">Go to staff login</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen overflow-hidden bg-[#0b132b]/10">
      {/* Sidebar */}
      <aside className={`fixed left-0 top-0 h-dvh flex flex-col border-r border-slate-200/60 bg-white/60 backdrop-blur z-40 w-64 ${sidebarOpen ? "translate-x-0" : "-translate-x-full"} transition-transform duration-300 lg:relative lg:h-full lg:translate-x-0 lg:w-64`}>
        <div className="flex items-center justify-between h-14 px-4 border-b border-slate-200/60 bg-white/80">
          <Link to="/staff/dashboard" className="flex items-center gap-2">
            <Building className="w-6 h-6 text-emerald-600" />
            <span className="font-bold text-xl tracking-tight text-slate-900">ECOM<span className="text-emerald-600">ERP</span></span>
          </Link>
          <button onClick={() => setSidebarOpen(false)} className="lg:hidden p-2 text-slate-500 hover:text-slate-900" aria-label="Close sidebar">
            <X className="w-5 h-5" />
          </button>
        </div>
        <div className="px-3 mb-2">
          <Link
            to="/"
            onClick={() => setSidebarOpen(false)}
            className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 transition-colors"
          >
            <Home className="w-4 h-4" />
            <span>Back to Home</span>
          </Link>
        </div>
        <div
          className="min-h-0 flex-1 overflow-y-scroll overscroll-contain p-3 pr-2 space-y-1"
          style={{
            scrollbarGutter: "stable",
            scrollbarWidth: "thin",
            scrollbarColor: "#94a3b8 #f1f5f9",
            WebkitOverflowScrolling: "touch",
          }}
        >
          <div className="px-3 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">Navigation</div>
          {workspaceError ? (
            <div className="px-3 py-2">
              <p className="text-xs text-rose-600">{workspaceError}</p>
              <button
                type="button"
                onClick={refetchWorkspace}
                className="mt-2 text-xs font-medium text-emerald-700 hover:underline"
              >
                Retry loading workspace
              </button>
            </div>
          ) : (
            <>
              {menu.map((item, index) => {
                const Icon = resolveIcon(item.icon);
                const active = isActive(item.route);
                const badge = item.route === "/staff/product-questions" ? pendingQaCount : null;
                return (
                  <div key={item.route}>
                    {item.group && menu[index - 1]?.group !== item.group && (
                      <div className="px-3 pt-4 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">{item.group}</div>
                    )}
                    <Link
                      to={item.route}
                      onClick={() => setSidebarOpen(false)}
                      className={`flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition ${
                        active
                          ? "bg-emerald-50 text-emerald-700 border-emerald-200 border"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 border-transparent"
                      }`}
                    >
                      <Icon className="w-5 h-5" />
                      {item.label}
                      {badge && badge > 0 && (
                        <span className="ml-auto px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500 text-white">{badge}</span>
                      )}
                    </Link>
                  </div>
                );
              })}
              {permissions && (permissions.includes("qa.answer") || permissions.includes("qa.moderate")) && !menu.some((m) => m.route === "/staff/product-questions") && (
                <div>
                  <Link
                    to="/staff/product-questions"
                    onClick={() => setSidebarOpen(false)}
                    className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition text-slate-600 hover:bg-slate-100 hover:text-slate-900 border-transparent"
                  >
                    <MessageCircle className="w-5 h-5" />
                    Product Questions
                    {pendingQaCount > 0 && (
                      <span className="ml-auto px-1.5 py-0.5 rounded text-[10px] font-bold bg-emerald-500 text-white">{pendingQaCount}</span>
                    )}
                  </Link>
                </div>
              )}
              {menu.length === 0 && (
                <div className="px-3 py-2 text-xs text-slate-400 italic">No menu items assigned to your role.</div>
              )}
            </>
          )}
        </div>
        <div className="p-3 border-t border-slate-200/60 bg-white/80">
          <div className="px-3 text-xs font-semibold uppercase tracking-wider text-slate-400 mb-3">Account</div>
          <button
            onClick={() => setAccountOpen(true)}
            className="flex w-full items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-slate-100 transition"
          >
            <UserCircle className="w-5 h-5" />
            <span>{employee?.name || userInfo?.name || "Employee"}</span>
            <ChevronRight className="w-4 h-4 ml-auto text-slate-400" />
          </button>
        </div>
      </aside>

      {/* Sidebar backdrop */}
      {sidebarOpen && (
        <div className="lg:hidden fixed inset-0 bg-black/40 z-30" onClick={() => setSidebarOpen(false)} />
      )}

      <div className="flex-1 flex flex-col overflow-hidden relative lg:ml-0">
        {/* Topbar */}
        <header className="sticky top-0 z-20 flex min-w-0 items-center justify-between px-3 py-3 sm:px-4 border-b border-slate-200 bg-[#0b132b] text-white shadow-sm">
          <div className="flex items-center gap-3">
            <button onClick={() => setSidebarOpen((o) => !o)} className="lg:hidden p-2 text-white hover:bg-white/10 rounded-lg" aria-label="Open sidebar">
              <Menu className="w-5 h-5" />
            </button>
            <Link to={homeRoute} className="flex items-center gap-1.5">
              <Building className="w-5 h-5 text-emerald-400" />
              <span className="font-bold text-sm tracking-tight">ECOM<span className="text-emerald-400">Staff</span></span>
            </Link>
            <Link to="/" className="ml-2 flex items-center gap-1 rounded-lg border border-transparent px-2 py-1.5 text-xs font-medium text-white hover:bg-white/10 transition md:px-3 md:py-2 md:text-sm">
              <Home className="w-4 h-4" />
              <span className="hidden md:inline">Back to Home</span>
            </Link>
          </div>
          <div className="hidden md:flex items-center gap-8">
            <form onSubmit={submitSearch} className="relative flex-1 max-w-md">
              <Search className="absolute left-2.5 top-2.5 w-4 h-4 text-slate-400" />
              <input
                type="text"
                placeholder="Search orders, customers, products..."
                value={searchText}
                onChange={(event) => setSearchText(event.target.value)}
                className="w-full h-9 pl-9 pr-4 bg-slate-900/50 border border-slate-700 rounded-xl text-sm text-white placeholder-slate-400 focus:outline-none focus:border-emerald-500"
              />
            </form>
            <button
              onClick={() => setNotifOpen(!notifOpen)}
              className="relative p-2 text-slate-300 hover:text-white hover:bg-white/10 rounded-lg transition"
              aria-label="Notifications"
            >
              <Bell className={`w-5 h-5 ${notifPulse ? "animate-pulse" : ""}`} />
              {unreadCount > 0 && (
                <span className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-emerald-500 border-2 border-[#0b132b]" />
              )}
            </button>
            <button
              type="button"
              onClick={() => setAccountOpen(true)}
              aria-label="Open account menu"
              aria-expanded={accountOpen}
              className="flex items-center gap-2 rounded-lg border-l border-slate-700 pl-4 text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-emerald-400"
            >
              <div className="text-left hidden sm:block">
                <p className="text-xs font-medium text-white">{employee?.name || userInfo?.name}</p>
                <p className="text-[10px] text-slate-400 uppercase">{employee?.role || userInfo?.role}</p>
              </div>
              {employee?.avatar ? (
                <img src={employee.avatar} alt="Profile" className="w-8 h-8 rounded-full border border-white/20" />
              ) : (
                <UserCircle className="w-8 h-8 text-slate-300" />
              )}
            </button>
          </div>
        </header>

        <main className="flex-1 min-w-0 overflow-y-auto bg-[#0b132b]/20 p-2 sm:p-4 lg:p-6 pb-[calc(env(safe-area-inset-bottom)+4rem)]">
          <Outlet context={{ employee, permissions }} />
        </main>
      </div>

      {/* Notifications panel */}
      <div className="fixed inset-0 z-50 hidden" style={{ display: notifOpen ? "block" : "none" }}>
        <div className="absolute inset-0 bg-black/40" onClick={() => setNotifOpen(false)} />
        <div className="absolute right-0 top-14 h-full w-full max-w-md bg-white border-l border-slate-200 shadow-2xl flex flex-col">
          <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
            <h2 className="font-bold text-slate-900">Notifications</h2>
            <button onClick={() => setNotifOpen(false)} className="text-slate-400 hover:text-slate-700"><X className="w-5 h-5" /></button>
          </div>
          <div className="flex-1 overflow-y-auto p-3 space-y-2">
            {notifLoading ? (
              <div className="p-4 text-center text-slate-500 text-sm">Loading...</div>
            ) : notifications.length === 0 ? (
              <div className="p-6 text-center text-slate-400 text-sm">No notifications.</div>
            ) : (
              notifications.map((n) => (
                <div key={n._id} className="border border-slate-100 rounded-xl p-3 hover:bg-slate-50 cursor-pointer transition group" onClick={() => { markRead(n._id); setNotifOpen(false); }}>
                  <div className="flex justify-between items-start gap-2">
                    <p className="text-sm text-slate-900">{n.message || n.title || "Notification"}</p>
                    <span className="text-[10px] text-slate-400">{new Date(n.createdAt || n.at || Date.now()).toLocaleString()} </span>
                  </div>
                  {n.read ? <span className="mt-2 text-xs text-slate-400">Read</span> : null}
                </div>
              ))
            )}
          </div>
        </div>
      </div>

      {/* Account dropdown */}
      <div className="fixed inset-0 z-50 hidden" style={{ display: accountOpen ? "block" : "none" }}>
        <div className="absolute inset-0 bg-black/40" onClick={() => setAccountOpen(false)} />
        <div className="absolute right-0 top-14 w-48 bg-white border border-slate-200 rounded-xl shadow-xl py-2">
          <div className="px-4 py-2 border-b border-slate-100">
            <p className="text-sm font-bold text-slate-900">{employee?.name || userInfo?.name}</p>
            <p className="text-xs text-slate-500">{employee?.role || userInfo?.role}</p>
          </div>
          <Link to="/staff/profile" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-sm text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"><UserCircle className="w-4 h-4" /> Profile</Link>
          <Link to="/staff/settings" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 px-4 py-2.5 text-sm text-slate-700 hover:bg-emerald-50 hover:text-emerald-700"><Settings className="w-4 h-4" /> Settings</Link>
          <Link to="/" onClick={() => setAccountOpen(false)} className="flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-medium text-slate-600 hover:bg-emerald-50 hover:text-emerald-700 transition-colors"><Home className="w-4 h-4" /> Back to Home</Link>
          <div className="h-px bg-slate-100 my-1"></div>
          <button onClick={doLogout} className="flex w-full items-center gap-2 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50"><LogOut className="w-4 h-4" /> Logout</button>
        </div>
      </div>
{["admin", "business-owner", "operations-manager", "accountant"].includes(
  String(employee?.role || userInfo?.role || "").trim().toLowerCase().replace(/_/g, "-")
) && <AdminChatWidget sidebarOpen={sidebarOpen} />}
    </div>
  );
};

export default StaffLayout;
