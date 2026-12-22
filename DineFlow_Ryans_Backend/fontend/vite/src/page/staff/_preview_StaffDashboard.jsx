import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import {
  LayoutDashboard, ShoppingBag, Package, Truck, CreditCard, RotateCcw, Scan,
  Banknote, Mail, Users, Shield, BarChart3, TrendingUp,
  AlertTriangle, RefreshCw, Clock, List, CheckCircle, LogOut, Sparkles,
  ChevronRight, TrendingDown, PackagePlus, Wallet, Target, MapPin, UserCheck,
  Inbox, ShieldAlert, Layers, Timer, CheckCheck, XCircle, Building2, Megaphone,
  UserPlus, CalendarClock, FileText, Boxes, ClipboardList, ArrowLeftRight,
  Percent, Receipt, Undo2, Store, Flag, Activity, Gauge,
} from "lucide-react";
import API from "../../services/api";
import { useWorkspace } from "../../context/WorkspaceContext";
import { useDashboardAnalytics, normalizeSeries, normalizeTargets } from "../../components/dashboard/useAnalytics";
import {
  AreaTrend, LineTrend, BarCompare, Donut, Progress, StackedBars, EmptyChart,
} from "../../components/dashboard/Charts";
import { KpiCard, TrendChart, DonutCard, EmptyState } from "../../components/dashboard/SharedDashboardUI";

const fmtInt = (n) => Number(n || 0).toLocaleString();
const safeObjects = (value) => Array.isArray(value)
  ? value.filter((item) => item && typeof item === "object" && !Array.isArray(item))
  : [];

const ICONS = {
  LayoutDashboard, ShoppingBag, Package, Truck, CreditCard, RotateCcw, Scan,
  Banknote, Mail, Users, Shield, BarChart3, TrendingUp,
  AlertTriangle, RefreshCw, Clock, List, CheckCircle, LogOut, Sparkles,
  ChevronRight, TrendingDown, PackagePlus, Wallet, Target, MapPin, UserCheck,
  Inbox, ShieldAlert, Layers, Timer, CheckCheck, XCircle, Building2, Megaphone,
  UserPlus, CalendarClock, FileText, Boxes, ClipboardList, ArrowLeftRight,
  Percent, Receipt, Undo2, Store, Flag, Activity, Gauge,
};
const resolveIcon = (name) => ICONS[name] || Package;

/* ── KPI tone system (emerald, sky, indigo, violet, amber, rose, orange, teal) ── */
const KPI_TONES = {
  emerald: {
    card: "border-emerald-200 from-emerald-50 to-white",
    accent: "from-emerald-500 to-teal-500 shadow-emerald-500/30",
    iconTile: "bg-emerald-100 text-emerald-700",
    chip: "bg-emerald-100/70 text-emerald-700 ring-emerald-200",
    link: "text-emerald-700",
    hover: "hover:border-emerald-300 hover:shadow-emerald-200/60",
  },
  sky: {
    card: "border-sky-200 from-sky-50 to-white",
    accent: "from-sky-500 to-cyan-500 shadow-sky-500/30",
    iconTile: "bg-sky-100 text-sky-700",
    chip: "bg-sky-100/70 text-sky-700 ring-sky-200",
    link: "text-sky-700",
    hover: "hover:border-sky-300 hover:shadow-sky-200/60",
  },
  indigo: {
    card: "border-indigo-200 from-indigo-50 to-white",
    accent: "from-indigo-500 to-violet-600 shadow-indigo-500/30",
    iconTile: "bg-indigo-100 text-indigo-700",
    chip: "bg-indigo-100/70 text-indigo-700 ring-indigo-200",
    link: "text-indigo-700",
    hover: "hover:border-indigo-300 hover:shadow-indigo-200/60",
  },
  violet: {
    card: "border-violet-200 from-violet-50 to-white",
    accent: "from-violet-500 to-fuchsia-600 shadow-violet-500/30",
    iconTile: "bg-violet-100 text-violet-700",
    chip: "bg-violet-100/70 text-violet-700 ring-violet-200",
    link: "text-violet-700",
    hover: "hover:border-violet-300 hover:shadow-violet-200/60",
  },
  amber: {
    card: "border-amber-200 from-amber-50 to-white",
    accent: "from-amber-500 to-orange-500 shadow-amber-500/30",
    iconTile: "bg-amber-100 text-amber-700",
    chip: "bg-amber-100/70 text-amber-700 ring-amber-200",
    link: "text-amber-700",
    hover: "hover:border-amber-300 hover:shadow-amber-200/60",
  },
  orange: {
    card: "border-orange-200 from-orange-50 to-white",
    accent: "from-orange-500 to-rose-500 shadow-orange-500/30",
    iconTile: "bg-orange-100 text-orange-700",
    chip: "bg-orange-100/70 text-orange-700 ring-orange-200",
    link: "text-orange-700",
    hover: "hover:border-orange-300 hover:shadow-orange-200/60",
  },
  rose: {
    card: "border-rose-200 from-rose-50 to-white",
    accent: "from-rose-500 to-red-500 shadow-rose-500/30",
    iconTile: "bg-rose-100 text-rose-700",
    chip: "bg-rose-100/70 text-rose-700 ring-rose-200",
    link: "text-rose-700",
    hover: "hover:border-rose-300 hover:shadow-rose-200/60",
  },
  teal: {
    card: "border-teal-200 from-teal-50 to-white",
    accent: "from-teal-500 to-emerald-600 shadow-teal-500/30",
    iconTile: "bg-teal-100 text-teal-700",
    chip: "bg-teal-100/70 text-teal-700 ring-teal-200",
    link: "text-teal-700",
    hover: "hover:border-teal-300 hover:shadow-teal-200/60",
  },
};
const kpiTone = (name) => KPI_TONES[name] || KPI_TONES.emerald;

const SERIES_TONES = {
  emerald: "#10b981", sky: "#0ea5e9", indigo: "#6366f1", violet: "#8b5cf6",
  amber: "#f59e0b", rose: "#f43f5e", slate: "#64748b",
};
const tone = (name) => SERIES_TONES[name] || SERIES_TONES.emerald;

const metricIcon = (key = "", label = "") => {
  if (/expense|refund|failed|overdue|suspended/i.test(`${key} ${label}`)) return "AlertTriangle";
  if (/purchase|pending|approval|lowstock|grn|delayed/i.test(`${key} ${label}`)) return "Clock";
  if (/revenue|sales|collected|profit/i.test(`${key} ${label}`)) return "TrendingUp";
  if (/stock|inventory|warehouse/i.test(`${key} ${label}`)) return "Package";
  if (/order|customer|ticket|shipment/i.test(`${key} ${label}`)) return "ShoppingBag";
  if (/employee|team/i.test(`${key} ${label}`)) return "Users";
  return "LayoutDashboard";
};

/* Colored KPI tile used by the role dashboard grids (the first 4 tiles get accent colors). */
const KpiTile = ({ label, value, to, toneName = "emerald", icon = "LayoutDashboard", play = false }) => {
  const t = kpiTone(toneName);
  const Icon = resolveIcon(icon);
  const card = (
    <div className={`group relative flex min-h-[132px] flex-col justify-between overflow-hidden rounded-2xl border bg-gradient-to-br ${t.card} p-4 shadow-[0_1px_2px_rgba(15,23,42,0.03)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_14px_30px_-18px_rgba(15,23,42,0.3)] ${t.hover} sm:p-5`}>
      <div aria-hidden="true" className={`pointer-events-none absolute inset-x-0 top-0 h-[3px] bg-gradient-to-r ${t.accent}`} />
      <div aria-hidden="true" className={`pointer-events-none absolute -right-10 -top-10 h-28 w-28 rounded-full bg-gradient-to-br ${t.accent} opacity-[0.14] blur-2xl transition duration-300 group-hover:opacity-25`} />
      <div className="relative flex items-start justify-between gap-3">
        <p className="text-[11px] font-semibold uppercase leading-tight tracking-[0.12em] text-slate-600">{label}</p>
        <span className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${t.accent} text-white shadow-lg transition duration-200 group-hover:scale-105`}>
          <Icon className="h-[18px] w-[18px]" aria-hidden="true" />
        </span>
      </div>
      <div className="relative">
        {play && (
          <span className={`mb-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 ${t.chip}`}>
            <TrendingUp className="h-3 w-3" aria-hidden="true" /> Live signal
          </span>
        )}
        <p className="text-2xl font-black leading-none tracking-tight text-slate-900 sm:text-[1.75rem]">{value}</p>
        {to && <span className={`mt-3 inline-flex items-center gap-1 text-[11px] font-semibold ${t.link} transition group-hover:gap-1.5`}>View details <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /></span>}
      </div>
    </div>
  );
  return to ? <Link to={to} className="block rounded-2xl outline-none">{card}</Link> : card;
};

/* Per-role KPI presentation: which keys are "hero" (accent colored) and are placed first. */
const ROLE_KPI_VIEW = {
  "operations-manager": { hero: ["pendingOrders", "unassignedOrders", "delayedOrders", "failedDeliveries"] },
  "branch-manager": { hero: ["teamToday", "teamAttendance", "stuckWork", "overdueExecution"] },
  "delivery-coordinator": { hero: ["shipmentsToDispatch", "outForDelivery", "failedDeliveries", "pendingCOD"] },
  accountant: { hero: ["collectedPayments", "paymentsToVerify", "pendingCOD", "openRefundRequests"] },
  "customer-support-agent": { hero: ["openTickets", "unassignedTickets", "agingTickets", "waitingCustomerTickets"] },
  "procurement-manager": { hero: ["requestsToConvert", "pendingPOs", "overduePurchaseOrders", "supplierDues"] },
  "product-manager": { hero: ["draftProducts", "pendingProductApprovals", "missingProductData", "lowStock"] },
  "marketing-manager": { hero: ["activeCampaigns", "coupons", "couponUsage"] },
  "sales-representative": { hero: ["myCustomers", "followUps", "overdueFollowUps"] },
  business: { hero: ["totalRevenue", "totalExpenses", "employees", "pendingApprovals"] },
  admin: { hero: ["branches", "warehouses", "employees", "suspended"] },
};

const KPI_ICON = {
  // operations manager
  pendingOrders: "ShoppingBag", unassignedOrders: "Inbox", delayedOrders: "Timer", failedDeliveries: "ShieldAlert",
  shipmentsToDispatch: "Truck", escalatedItems: "Flag", pendingOperationalReviews: "ClipboardList",
  warehouseWorkload: "Boxes", deliveryCoordinatorWorkload: "MapPin",
  // branch manager
  teamToday: "Users", teamAttendance: "UserCheck", stuckWork: "AlertTriangle", overdueExecution: "CalendarClock",
  todayRevenue: "Wallet", todayOrders: "ShoppingBag", branchSales: "TrendingUp", branchProfitLoss: "Percent",
  pendingReviews: "FileText", escalatedWork: "Flag", expensesToApprove: "Receipt", purchaseRequestsToApprove: "ClipboardList",
  // delivery coordinator
  outForDelivery: "Truck", pendingCOD: "Banknote",
  // accountant
  collectedPayments: "CreditCard", paymentsToVerify: "Receipt", openRefundRequests: "RotateCcw", openExpenses: "Banknote",
  // customer support
  openTickets: "Inbox", unassignedTickets: "Mail", agingTickets: "Timer", waitingCustomerTickets: "Clock",
  openReturns: "Undo2", warrantyClaims: "Shield",
  // procurement
  requestsToConvert: "ClipboardList", pendingPOs: "PackagePlus", overduePurchaseOrders: "CalendarClock",
  supplierDues: "Receipt", pendingGRNs: "Layers",
  // product manager
  draftProducts: "FileText", pendingProductApprovals: "CheckCheck", missingProductData: "AlertTriangle", lowStock: "Boxes",
  // marketing
  activeCampaigns: "Megaphone", coupons: "Layers", couponUsage: "Percent",
  // sales
  myCustomers: "UserPlus", followUps: "Clock", overdueFollowUps: "CalendarClock",
  // business owner
  totalRevenue: "TrendingUp", totalExpenses: "Receipt", employees: "Users", pendingApprovals: "CheckCheck",
  pendingPurchases: "PackagePlus", pendingRefunds: "RotateCcw",
  // admin
  branches: "Building2", warehouses: "Boxes", suspended: "XCircle",
};

/* Accent palette: the first 4 tiles of every role grid are colored (hero), the rest stay soft/neutral. */
const HERO_TONES = ["emerald", "sky", "amber", "rose"];
const REST_TONES = ["indigo", "violet", "teal", "orange"];

const MetricCards = ({ data, keys, roleKey = "" }) => {
  const kpis = data?.kpis && typeof data.kpis === "object" ? data.kpis : {};
  const view = ROLE_KPI_VIEW[roleKey] || {};
  const present = keys.filter((key) => kpis[key]);
  // Hero keys are always positioned first (branch-manager wants its top signals first).
  const heroKeys = (view.hero && view.hero.length ? view.hero : present.slice(0, 4)).filter((key) => present.includes(key)).slice(0, 4);
  const ordered = [...heroKeys, ...present.filter((key) => !heroKeys.includes(key))];
  const heroTone = (key) => HERO_TONES[heroKeys.indexOf(key)] || "emerald";
  const restTone = (key) => REST_TONES[Math.max(0, present.indexOf(key) - heroKeys.length) % REST_TONES.length];
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {ordered.map((key) => {
        const isHero = heroKeys.includes(key);
        return (
          <KpiTile
            key={key}
            label={kpis[key].label}
            value={fmtInt(kpis[key].value)}
            to={kpis[key].to}
            icon={KPI_ICON[key] || metricIcon(key, kpis[key].label)}
            toneName={isHero ? heroTone(key) : restTone(key)}
            play={!isHero}
          />
        );
      })}
    </div>
  );
};

const ActionItem = ({ label, to, icon: IconName }) => {
  const Icon = resolveIcon(IconName);
  return (
    <Link to={to || "#"} onClick={(e) => { if (!to) e.preventDefault(); }} className="group flex items-center gap-2.5 rounded-xl border border-transparent px-3.5 py-2.5 text-sm text-slate-600 transition hover:border-emerald-200 hover:bg-emerald-50 hover:text-emerald-800">
      <Icon className="h-4 w-4 shrink-0" />
      <span className="truncate">{label}</span>
      <ChevronRight className="ml-auto h-3.5 w-3.5 text-slate-300 transition group-hover:translate-x-0.5 group-hover:text-emerald-600" />
    </Link>
  );
};

const DashboardActions = ({ items = [] }) => (
  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2 lg:grid-cols-3">
    {items.map((item, index) => <ActionItem key={`${item.label}-${index}`} label={item.label} to={item.to} icon={item.icon || "LayoutDashboard"} />)}
  </div>
);

const DashboardQueue = ({ title, items, empty, tone = "emerald" }) => (
  <section className="mb-6 overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_12px_32px_-20px_rgba(15,23,42,0.35)]">
    <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50 via-white to-white px-5 py-4">
      <span className="flex items-center gap-2 text-sm font-bold uppercase tracking-wider text-slate-900">
        <span className={`h-1.5 w-1.5 rounded-full ${tone === "rose" ? "bg-rose-500" : tone === "sky" ? "bg-sky-500" : "bg-emerald-500"}`} /> {title}
      </span>
    </div>
    <div className="p-4">
      {safeObjects(items).length
        ? <ul className="divide-y divide-slate-100">{safeObjects(items).map((item, index) => (
            <li key={`${item.label}-${index}`} className="flex items-center justify-between gap-3 py-3 text-sm">
              <div><p className="font-medium text-slate-900">{item.label || item.entity}</p><p className="text-xs text-slate-500">{item.action || item.status || ""}</p></div>
              {item.to && <Link to={item.to} className="shrink-0 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100">Open</Link>}
            </li>
          ))}</ul>
        : <p className="py-6 text-center text-sm text-slate-500">{empty}</p>}
    </div>
  </section>
);

const PANEL_TONES = {
  emerald: { eyebrow: "text-emerald-600", badge: "bg-emerald-50 text-emerald-700 ring-emerald-100" },
  sky: { eyebrow: "text-sky-600", badge: "bg-sky-50 text-sky-700 ring-sky-100" },
  amber: { eyebrow: "text-amber-600", badge: "bg-amber-50 text-amber-700 ring-amber-100" },
  rose: { eyebrow: "text-rose-600", badge: "bg-rose-50 text-rose-700 ring-rose-100" },
  indigo: { eyebrow: "text-indigo-600", badge: "bg-indigo-50 text-indigo-700 ring-indigo-100" },
  violet: { eyebrow: "text-violet-600", badge: "bg-violet-50 text-violet-700 ring-violet-100" },
};

const Panel = ({ eyebrow, title, badge, children, className = "", actions = null, tone = "emerald" }) => {
  const t = PANEL_TONES[tone] || PANEL_TONES.emerald;
  return (
    <section className={`overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_12px_32px_-20px_rgba(15,23,42,0.3)] transition hover:shadow-[0_18px_40px_-22px_rgba(15,23,42,0.4)] ${className}`}>
      <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50 via-white to-white px-5 py-4">
        <div>
          {eyebrow && <p className={`text-[11px] font-bold uppercase tracking-[0.16em] ${t.eyebrow}`}>{eyebrow}</p>}
          <h3 className="mt-0.5 text-base font-bold text-slate-900">{title}</h3>
        </div>
        <div className="flex items-center gap-2">
          {actions}
          {badge !== undefined && badge !== null && <span className={`rounded-full px-2.5 py-1 text-xs font-bold ring-1 ${t.badge}`}>{badge}</span>}
        </div>
      </div>
      <div className="p-4 sm:p-5">{children}</div>
    </section>
  );
};

const RingGauge = ({ value = 0, total = 0, label, sub, toneName = "emerald", suffix = "" }) => {
  const safeTotal = Number(total) > 0 ? Number(total) : 0;
  const safeValue = Math.max(0, Number(value) || 0);
  const pct = safeTotal > 0 ? Math.min(100, Math.round((safeValue / safeTotal) * 100)) : 0;
  const color = tone(toneName);
  const radius = 42;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference * (1 - pct / 100);
  return (
    <div className="flex flex-col items-center gap-2 rounded-2xl border border-slate-100 bg-gradient-to-b from-slate-50 to-white px-3 py-4">
      <div className="relative h-28 w-28">
        <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90 drop-shadow-sm" aria-hidden="true">
          <circle cx="50" cy="50" r={radius} fill="none" stroke="#e2e8f0" strokeWidth="9" />
          <circle cx="50" cy="50" r={radius} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round" strokeDasharray={circumference} strokeDashoffset={offset} />
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-2xl font-black text-slate-900">{pct}%</span>
          <span className="text-[10px] font-medium text-slate-500">{fmtInt(safeValue)}{suffix}/{fmtInt(safeTotal)}{suffix}</span>
        </div>
      </div>
      <p className="text-center text-xs font-semibold text-slate-700">{label}</p>
      {sub && <p className="text-center text-[10px] text-slate-400">{sub}</p>}
    </div>
  );
};

const OperationsManagerDashboard = ({ data, onRefresh }) => {
  const tower = data.controlTower || {};
  const kpis = data?.kpis || {};
  const kpiVal = (key) => Number(kpis[key]?.value) || 0;
  const [selectedWarehouse, setSelectedWarehouse] = useState("");
  const [selectedOrderIds, setSelectedOrderIds] = useState([]);
  const [reasonByShipment, setReasonByShipment] = useState({});
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  const warehouseById = new Map((tower.warehouses || []).map((w) => [String(w._id), w]));

  const assignOrders = async (orderIds) => {
    if (!selectedWarehouse || !orderIds.length) return;
    setBusy(true); setActionError(""); setActionMessage("");
    try {
      const path = orderIds.length === 1 ? "/staff/operations/orders/assign" : "/staff/operations/orders/bulk-assign";
      const body = orderIds.length === 1 ? { orderId: orderIds[0], warehouseId: selectedWarehouse } : { orderIds, warehouseId: selectedWarehouse };
      await API.post(path, body);
      setSelectedOrderIds([]);
      const manager = warehouseById.get(selectedWarehouse);
      setActionMessage(`Routed ${orderIds.length} order${orderIds.length === 1 ? "" : "s"} to ${manager?.name || "the selected warehouse"}'s warehouse manager.`);
      await onRefresh();
    } catch (error) {
      setActionError(error.response?.data?.message || "Unable to route the selected orders.");
    } finally { setBusy(false); }
  };

  const decideDelivery = async (shipmentId, decision) => {
    const reason = String(reasonByShipment[shipmentId] || "").trim();
    if (!reason) { setActionError("Enter a reason before choosing a failed-delivery action."); return; }
    setBusy(true); setActionError(""); setActionMessage("");
    try {
      await API.post(`/staff/operations/shipments/${shipmentId}/failed-delivery-decision`, { decision, reason });
      setActionMessage(`Failed delivery recorded: ${decision.replace(/-/g, " ")}.`);
      await onRefresh();
    } catch (error) {
      setActionError(error.response?.data?.message || "Unable to update this failed delivery.");
    } finally { setBusy(false); }
  };

  const toggleOrder = (orderId) => setSelectedOrderIds((current) => (
    current.includes(orderId) ? current.filter((id) => id !== orderId) : [...current, orderId]
  ));
  const fmtDate = (value) => value ? new Date(value).toLocaleString() : "—";

  const delayed = safeObjects(tower.delayedOrders);
  const unassigned = safeObjects(tower.unassignedOrders);
  const failed = safeObjects(tower.failedDeliveries);
  const dispatchPlan = safeObjects(tower.dispatchPlan);
  const escalated = safeObjects(tower.escalatedItems);
  const warehouseLoad = safeObjects(tower.warehouseWorkload);
  const coordLoad = safeObjects(tower.deliveryCoordinatorWorkload);

  const workloadSegments = [
    { label: "Warehouse operators", value: warehouseLoad.reduce((sum, m) => sum + Number(m.openTasks || 0), 0) },
    { label: "Coordinators", value: coordLoad.reduce((sum, m) => sum + Number(m.openTasks || 0), 0) },
  ];
  const ordersTotal = kpiVal("pendingOrders");
  const ordersDrained = Math.max(0, ordersTotal - unassigned.length);
  const slaAtRisk = delayed.length + failed.length + kpiVal("escalatedItems");
  const loadTotal = workloadSegments.reduce((sum, s) => sum + s.value, 0);
  const warehouseShare = loadTotal ? Math.round((workloadSegments[0].value / loadTotal) * 100) : 0;
  const commandStats = [
    { label: "Pending orders", value: ordersTotal, icon: "ShoppingBag", tone: "emerald" },
    { label: "Unassigned backlog", value: unassigned.length, icon: "Inbox", tone: "sky" },
    { label: "SLA breaches", value: delayed.length, icon: "Timer", tone: "amber" },
    { label: "Failed deliveries", value: failed.length, icon: "ShieldAlert", tone: "rose" },
  ];
  const quickLinks = [
    { label: "Route orders", description: "Assign warehouse", to: "/staff/orders", icon: "Inbox", tone: "sky" },
    { label: "Dispatch plan", description: "Shipments today", to: "/staff/shipments", icon: "Truck", tone: "emerald" },
    { label: "Escalated work", description: "Manager attention", to: "/staff/team?tab=stuck", icon: "Flag", tone: "amber" },
    { label: "Submitted reviews", description: "Approve work", to: "/staff/team?tab=reviews", icon: "ClipboardList", tone: "violet" },
  ];

  return (
    <>
      {/* Hero command banner */}
      <section className="mb-6 overflow-hidden rounded-3xl border border-slate-200/80 bg-[#0f172a] text-white shadow-[0_18px_44px_-24px_rgba(15,23,42,0.65)]">
        <div className="relative px-5 py-6 sm:px-7">
          <div aria-hidden="true" className="pointer-events-none absolute -left-16 -top-24 h-64 w-64 rounded-full bg-emerald-500/25 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -right-10 -top-20 h-56 w-56 rounded-full bg-sky-500/25 blur-3xl" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-px bg-gradient-to-r from-transparent via-emerald-400/70 to-transparent" />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="inline-flex items-center gap-1.5 rounded-full bg-emerald-400/15 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-300 ring-1 ring-emerald-400/30">
                <Activity className="h-3 w-3" aria-hidden="true" /> Live command center
              </p>
              <h2 className="mt-2 text-xl font-black tracking-tight sm:text-2xl">Operations control tower</h2>
              <p className="mt-1 max-w-2xl text-sm text-slate-300">Order flow, SLA breaches, and dispatch workload in one view.</p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-xs font-semibold text-slate-200 ring-1 ring-white/15">
                <Gauge className="h-3.5 w-3.5 text-emerald-300" aria-hidden="true" /> {loadTotal} open tasks
              </span>
              {onRefresh && (
                <button type="button" onClick={onRefresh} className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-500 px-3 py-1.5 text-xs font-bold text-white transition hover:bg-emerald-400">
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" /> Refresh
                </button>
              )}
            </div>
          </div>
          <div className="relative mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            {commandStats.map((stat) => {
              const t = kpiTone(stat.tone);
              const Icon = resolveIcon(stat.icon);
              return (
                <div key={stat.label} className="rounded-2xl border border-white/10 bg-white/[0.06] p-3 backdrop-blur-sm transition hover:bg-white/[0.1]">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">{stat.label}</p>
                    <span className={`flex h-7 w-7 items-center justify-center rounded-lg bg-gradient-to-br ${t.accent} text-white`}>
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    </span>
                  </div>
                  <p className="mt-1.5 text-2xl font-black leading-none tracking-tight">{stat.value}</p>
                </div>
              );
            })}
          </div>
          <div className="relative mt-4 grid gap-2 text-xs sm:grid-cols-3">
            <div className="rounded-xl bg-white/[0.06] px-3 py-2 text-slate-300">
              <span className="font-semibold text-white">{ordersDrained}</span> orders ready to route · <span className="font-semibold text-white">{unassigned.length}</span> awaiting assignment
            </div>
            <div className="rounded-xl bg-white/[0.06] px-3 py-2 text-slate-300">
              <span className="font-semibold text-white">{slaAtRisk}</span> SLA signals need action <span className="text-slate-500">(delayed · failed · escalated)</span>
            </div>
            <div className="rounded-xl bg-white/[0.06] px-3 py-2 text-slate-300">
              Warehouse capacity holds <span className="font-semibold text-white">{warehouseShare}%</span> of open workload
            </div>
          </div>
          <div className="relative mt-4 flex flex-wrap gap-2">
            {quickLinks.map((link) => {
              const t = kpiTone(link.tone);
              const Icon = resolveIcon(link.icon);
              return (
                <Link key={link.label} to={link.to} className="group inline-flex items-center gap-2 rounded-xl bg-white/10 px-3 py-2 text-xs font-semibold text-slate-100 ring-1 ring-white/10 transition hover:bg-white/20">
                  <span className={`flex h-6 w-6 items-center justify-center rounded-lg bg-gradient-to-br ${t.accent} text-white`}>
                    <Icon className="h-3 w-3" aria-hidden="true" />
                  </span>
                  {link.label}
                  <span className="hidden text-slate-400 sm:inline">· {link.description}</span>
                  <ChevronRight className="h-3.5 w-3.5 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-white" aria-hidden="true" />
                </Link>
              );
            })}
          </div>
        </div>
      </section>

      {(actionError || actionMessage) && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {actionError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{actionError}</p>}
          {actionMessage && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{actionMessage}</p>}
        </div>
      )}
      <MetricCards roleKey="operations-manager" data={data} keys={["pendingOrders", "unassignedOrders", "delayedOrders", "failedDeliveries", "shipmentsToDispatch", "escalatedItems", "pendingOperationalReviews", "warehouseWorkload", "deliveryCoordinatorWorkload"]} />

      <div className="my-6 grid gap-6 lg:grid-cols-3">
        <Panel tone="sky" eyebrow="Backlog" title="Unassigned orders" badge={unassigned.length}>
          {unassigned.length ? <ul className="divide-y divide-slate-100">{unassigned.slice(0, 8).map((order) => (
            <li key={order._id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span><span className="block font-medium text-slate-900">{order.orderNumber}</span><span className="text-xs text-slate-500">{order.orderStatus}</span></span>
              <input type="checkbox" aria-label={`Select ${order.orderNumber}`} checked={selectedOrderIds.includes(order._id)} onChange={() => toggleOrder(order._id)} className="h-4 w-4 rounded border-slate-300 text-emerald-600" />
            </li>
          ))}</ul> : <EmptyChart label="No unassigned orders" height={120} />}
        </Panel>
        <Panel tone="rose" eyebrow="Breaches" title="Delayed orders (past SLA)" badge={delayed.length}>
          {delayed.length ? <ul className="divide-y divide-slate-100">{delayed.slice(0, 8).map((order) => (
            <li key={order._id} className="py-2.5"><p className="text-sm font-medium text-slate-900">{order.orderNumber}</p><p className="text-xs text-slate-500">{order.orderStatus} · {order.reason}</p></li>
          ))}</ul> : <EmptyChart label="No delayed orders" height={120} />}
        </Panel>
        <Panel tone="indigo" eyebrow="Efficiency" title="Workload by role" badge={loadTotal ? `${loadTotal} open` : "Clear"}>
          <StackedBars segments={workloadSegments} height={110} />
          <div className="mt-3 space-y-2 text-sm">
            {warehouseLoad.map((m) => <div key={m._id} className="flex justify-between gap-2"><span className="truncate text-slate-600">{m.name} · operator</span><strong>{m.openTasks} open</strong></div>)}
            {coordLoad.map((m) => <div key={m._id} className="flex justify-between gap-2"><span className="truncate text-slate-600">{m.name} · coordinator</span><strong>{m.openTasks} open</strong></div>)}
          </div>
        </Panel>
      </div>

      <div className="my-6 grid gap-6 lg:grid-cols-2">
        <Panel tone="emerald" eyebrow="Assign" title="Route orders to a warehouse">
          <div className="flex flex-wrap items-end gap-2">
            <select aria-label="Assignment warehouse" value={selectedWarehouse} onChange={(e) => setSelectedWarehouse(e.target.value)} className="h-10 flex-1 rounded-xl border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:outline-none">
              <option value="">Select warehouse</option>
              {(tower.warehouses || []).map((w) => { const m = w.manager; return <option key={w._id} value={w._id}>{w.name}{m ? ` · ${m.name}` : ""}</option>; })}
            </select>
            <button type="button" disabled={busy || !selectedOrderIds.length || !selectedWarehouse} onClick={() => assignOrders(selectedOrderIds)} className="h-10 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:opacity-50">Route selected ({selectedOrderIds.length})</button>
          </div>
          <div className="mt-3"><DashboardActions items={[{ label: "Open dispatch assignments", to: "/staff/dispatch-assignments", icon: "Truck" }]} /></div>
        </Panel>
        <Panel tone="sky" eyebrow="Plan" title="Today's dispatch plan" badge={dispatchPlan.length}>
          {dispatchPlan.length ? <ul className="divide-y divide-slate-100">{dispatchPlan.slice(0, 10).map((s) => (
            <li key={s._id} className="py-2.5"><p className="text-sm font-medium text-slate-900">{s.shipmentNumber} · {s.order?.orderNumber || "Order"}</p><p className="text-xs text-slate-500">{s.status} · {s.warehouse?.name || "Warehouse"} · {fmtDate(s.createdAt)}</p></li>
          ))}</ul> : <EmptyChart label="No shipments on today's plan" height={120} />}
        </Panel>
      </div>

      <Panel tone="rose" eyebrow="Exceptions" title="Failed deliveries — decide &amp; record a reason" badge={failed.length}>
        {failed.length ? <ul className="divide-y divide-slate-100">{failed.map((shipment) => (
          <li key={shipment._id} className="py-3">
            <p className="text-sm font-medium text-slate-900">{shipment.shipmentNumber} · {shipment.order?.orderNumber || "Order"}</p>
            <p className="mb-2 text-xs text-slate-500">{shipment.failureReason || "No failure reason"} · {shipment.warehouse?.name || "Warehouse"} · {fmtDate(shipment.failedAt)}</p>
            <input aria-label={`Reason for ${shipment.shipmentNumber}`} value={reasonByShipment[shipment._id] || ""} onChange={(e) => setReasonByShipment((c) => ({ ...c, [shipment._id]: e.target.value }))} placeholder="Required decision reason" className="mb-2 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-emerald-500 focus:outline-none" />
            <div className="flex flex-wrap gap-2">{[["retry", "Re-attempt"], ["return-to-origin", "Return to origin"], ["cancel", "Cancel"]].map(([decision, label]) => (
              <button key={decision} type="button" disabled={busy} onClick={() => decideDelivery(shipment._id, decision)} className="rounded-xl border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-50">{label}</button>
            ))}</div>
          </li>
        ))}</ul> : <EmptyChart label="No failed deliveries need a decision" height={120} />}
      </Panel>

      <div className="my-6 grid gap-6 lg:grid-cols-2">
        <Panel tone="amber" eyebrow="Attention" title="Escalated work" badge={escalated.length}>
          {escalated.length ? <ul className="divide-y divide-slate-100">{escalated.slice(0, 8).map((item) => (
            <li key={item._id} className="py-2.5"><p className="text-sm font-medium text-slate-900">{item.title}</p><p className="text-xs text-slate-500">{item.taskNumber} · {item.assignedTo?.name || "Unassigned"}</p></li>
          ))}</ul> : <EmptyChart label="No escalated tasks" height={120} />}
        </Panel>
        <Panel tone="violet" eyebrow="Reviews" title="Pending operational reviews" badge={kpiVal("pendingOperationalReviews")}>
          <EmptyChart label="No submitted work awaiting your review" height={160} />
        </Panel>
      </div>
    </>
  );
};

const BranchManagerDashboard = ({ data, employee }) => {
  const analytics = useDashboardAnalytics({ employee });
  const teamRoster = safeObjects(data.roleData?.teamRoster);
  const kpis = data?.kpis || {};
  const teamTotal = Number(kpis.teamToday?.value ?? teamRoster.length) || teamRoster.length;
  const checkedIn = Number(kpis.teamAttendance?.value ?? teamRoster.filter((m) => m.attendance?.checkedIn).length) || 0;
  const series = normalizeSeries(analytics?.series);
  const revenue = Number(kpis.todayRevenue?.value) || 0;
  const orders = Number(kpis.todayOrders?.value) || 0;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">Branch team today</h2><p className="mt-1 text-sm text-slate-500">Sales movement, attendance, and operational workload for your branch.</p></div>
      </div>
      <MetricCards roleKey="branch-manager" data={data} keys={["teamToday", "teamAttendance", "stuckWork", "overdueExecution", "todayRevenue", "todayOrders", "branchSales", "branchProfitLoss", "pendingReviews", "escalatedWork", "expensesToApprove", "purchaseRequestsToApprove"]} />

      <div className="my-6 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Panel eyebrow="Sales signal" title="Branch revenue trend" badge={series.length ? `${series.length} points` : "No data"}>
          {series.length > 1
            ? <AreaTrend data={series.slice(-12)} color="emerald" labels={series.slice(-12).map((s) => s.label)} height={260} />
            : <EmptyChart label="No branch sales movement in this period" height={260} />}
          <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div><p className="text-[11px] uppercase tracking-wide text-slate-400">Today revenue</p><p className="text-base font-black text-slate-900">৳ {fmtInt(revenue)}</p></div>
            <div><p className="text-[11px] uppercase tracking-wide text-slate-400">Today orders</p><p className="text-base font-black text-slate-900">{fmtInt(orders)}</p></div>
            <div><p className="text-[11px] uppercase tracking-wide text-slate-400">Branch sales</p><p className="text-base font-black text-slate-900">৳ {fmtInt(kpis.branchSales?.value)}</p></div>
            <div><p className="text-[11px] uppercase tracking-wide text-slate-400">P&amp;L</p><p className={`text-base font-black ${Number(kpis.branchProfitLoss?.value) >= 0 ? "text-emerald-700" : "text-rose-700"}`}>৳ {fmtInt(kpis.branchProfitLoss?.value)}</p></div>
          </div>
        </Panel>
        <Panel eyebrow="Team" title="Attendance pulse">
          <div className="grid gap-3 sm:grid-cols-2">
            <RingGauge value={checkedIn} total={teamTotal} label="Checked in today" sub="of active branch team" tone="emerald" />
            <RingGauge value={Number(kpis.stuckWork?.value) || 0} total={Math.max(teamTotal, Number(kpis.stuckWork?.value) || 0, 1)} label="Stuck work" sub="needs manager action" tone="rose" />
          </div>
          <div className="mt-3">
            <Progress value={checkedIn} target={teamTotal} label="Attendance completion" color="emerald" />
          </div>
        </Panel>
      </div>

      <div className="my-6 grid gap-6 lg:grid-cols-2">
        <Panel eyebrow="Approvals" title="Expenses &amp; reviews to approve" badge={safeObjects(data.pendingApprovals).length}>
          {safeObjects(data.pendingApprovals).length ? <ul className="divide-y divide-slate-100">{safeObjects(data.pendingApprovals).slice(0, 8).map((item, i) => (
            <li key={i} className="py-2.5 text-sm"><p className="font-medium text-slate-900">{item.label || item.entity}</p><p className="text-xs text-slate-500">{item.action || item.status}</p></li>
          ))}</ul> : <EmptyChart label="No branch approvals are pending" height={140} />}
        </Panel>
        <Panel eyebrow="Alerts" title="Stuck work &amp; escalations" badge={safeObjects(data.alerts).length} tone="rose">
          {safeObjects(data.alerts).length ? <ul className="divide-y divide-slate-100">{safeObjects(data.alerts).slice(0, 8).map((item, i) => (
            <li key={i} className="py-2.5 text-sm"><p className="font-medium text-slate-900">{item.label || item.entity}</p><p className="text-xs text-slate-500">{item.action || item.status}</p></li>
          ))}</ul> : <EmptyChart label="No branch alerts" height={140} />}
        </Panel>
      </div>

      <Panel eyebrow="Team" title="Attendance and workload" badge={teamRoster.length}>
        {teamRoster.length ? <ul className="divide-y divide-slate-100">{teamRoster.map((member) => (
          <li key={member._id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
            <span><span className="block font-medium text-slate-900">{member.name}</span><span className="text-xs text-slate-500">{member.role}</span></span>
            <span className="text-right text-xs text-slate-500">{member.attendance?.checkedIn ? "Checked in" : "Not checked in"} · {member.openTasks || 0} open · {member.overdueTasks || 0} overdue</span>
          </li>
        ))}</ul> : <EmptyChart label="Team attendance is unavailable until a branch team is assigned." height={140} />}
      </Panel>

      <div className="my-6">
        <Panel eyebrow="Actions" title="Jump to">
          <DashboardActions items={[
            { label: "Open team workload", to: "/staff/team", icon: "Users" },
            { label: "Review expenses", to: "/staff/expenses", icon: "Banknote" },
            { label: "Branch sales", to: "/staff/orders", icon: "TrendingUp" },
          ]} />
        </Panel>
      </div>
    </>
  );
};

const WarehouseManagerDashboard = ({ data, onRefresh }) => {
  const fulfillmentTasks = safeObjects(data.roleData?.fulfillmentTasks);
  const operators = safeObjects(data.roleData?.warehouseOperators);
  const inventory = data.inventory || {};
  const pickTasks = safeObjects(data.roleData?.pickProgress);
  const [selectedTaskIds, setSelectedTaskIds] = useState([]);
  const [operatorId, setOperatorId] = useState("");
  const [taskType, setTaskType] = useState("order-picking");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const toggleTask = (taskId) => setSelectedTaskIds((current) => current.includes(taskId) ? current.filter((id) => id !== taskId) : [...current, taskId]);
  const bulkDelegate = async () => {
    if (!selectedTaskIds.length || !operatorId) return;
    setBusy(true); setMessage(""); setError("");
    try {
      const response = await API.post("/staff/operations/warehouse/bulk-delegate", { parentTaskIds: selectedTaskIds, operatorId, taskType, priority: "high" });
      const payload = response.data?.data || response.data;
      setMessage(`${payload?.total || selectedTaskIds.length} fulfillment task(s) assigned.`);
      setSelectedTaskIds([]);
      await onRefresh();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to assign the selected tasks.");
    } finally { setBusy(false); }
  };

  const kpis = data?.kpis || {};
  const kpi = (key) => kpis[key]?.value;
  const stockSegments = [
    { label: "Available", value: Number(inventory.totalAvailableStock) || 0 },
    { label: "Reserved", value: Number(inventory.totalReservedStock) || 0 },
    { label: "Low", value: Number(inventory.lowStockCount) || 0 },
    { label: "Out", value: Number(inventory.outOfStockCount) || 0 },
  ];
  const donutTotal = Number(inventory.totalPhysicalStock) || 0;

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-purple-100 text-purple-600">
          <Package className="h-5 w-5" />
        </span>
        <div className="min-w-0">
          <h2 className="text-lg font-black tracking-tight text-slate-900 sm:text-xl">Warehouse Manager Dashboard</h2>
          <p className="mt-0.5 text-sm text-slate-600">Stock position, valuation, and fulfillment throughput for your warehouses.</p>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Warehouse Stock Value" value={`৳ ${fmtInt(kpi("stockValue"))}`} icon={Wallet} toneName="green" />
        <KpiCard label="Low Stock Products" value={fmtInt(kpi("lowStock"))} icon={Package} toneName="blue" />
        <KpiCard label="Out of Stock" value={fmtInt(kpi("outOfStock"))} icon={AlertTriangle} toneName="orange" />
        <KpiCard label="Pending GRNs" value={fmtInt(kpi("pendingGRNs"))} icon={List} toneName="purple" />
      </div>

      <div className="my-6 grid gap-6 lg:grid-cols-3">
        <Panel className="lg:col-span-2" eyebrow="Trend" title="Stock movement" badge={`${pickTasks.length} pick tasks`}>
          <TrendChart
            data={[]}
            toneName="green"
            height={260}
            emptyLabel="No stock movement series available for this period"
          />
        </Panel>
        <Panel eyebrow="Distribution" title="Stock distribution">
          <DonutCard
            data={stockSegments}
            centerLabel="Physical units"
            centerValue={fmtInt(donutTotal)}
            emptyLabel="No stock data available"
          />
        </Panel>
      </div>

      <Panel eyebrow="Assign" title="Bulk fulfillment assignment" badge={`${selectedTaskIds.length} selected`}>
        <div className="flex flex-wrap items-end gap-2">
          <select value={taskType} onChange={(e) => setTaskType(e.target.value)} aria-label="Fulfillment stage" className="h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:outline-none">
            <option value="order-picking">Picking</option><option value="order-packing">Packing</option>
          </select>
          <select value={operatorId} onChange={(e) => setOperatorId(e.target.value)} aria-label="Warehouse operator" className="h-10 min-w-56 rounded-xl border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:outline-none">
            <option value="">Select warehouse operator</option>
            {operators.map((o) => <option key={o._id} value={o._id}>{o.name}{o.employeeId ? ` · ${o.employeeId}` : ""}</option>)}
          </select>
          <button type="button" onClick={bulkDelegate} disabled={busy || !selectedTaskIds.length || !operatorId} className="h-10 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
            {busy ? "Assigning..." : `Assign selected (${selectedTaskIds.length})`}
          </button>
        </div>
        {error && <p role="alert" className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {message && <p role="status" className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>}
        <div className="mt-3">
          <button type="button" onClick={() => setSelectedTaskIds(selectedTaskIds.length === fulfillmentTasks.length ? [] : fulfillmentTasks.map((t) => t._id))} className="mb-2 text-xs font-semibold text-emerald-700">
            {selectedTaskIds.length === fulfillmentTasks.length ? "Clear selection" : "Select all"}
          </button>
          <ul className="divide-y divide-slate-100">
            {fulfillmentTasks.map((task) => (
              <li key={task._id} className="flex flex-wrap items-center justify-between gap-3 py-2.5">
                <label className="flex items-center gap-3">
                  <input type="checkbox" checked={selectedTaskIds.includes(task._id)} onChange={() => toggleTask(task._id)} className="h-4 w-4 rounded border-slate-300 text-emerald-600" />
                  <span><span className="block font-medium text-slate-900">{task.relatedEntityNumber ? `Order ${task.relatedEntityNumber}` : task.title}</span><span className="text-xs text-slate-500">{task.status.replace(/-/g, " ")}</span></span>
                </label>
                <Link to={`/staff/tasks/${task._id}`} className="shrink-0 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100">Open task</Link>
              </li>
            ))}
          </ul>
          {!fulfillmentTasks.length && <div className="mt-2"><EmptyState label="No orders are waiting for warehouse fulfillment" height={120} /></div>}
        </div>
      </Panel>

      <div className="my-6 grid gap-6 lg:grid-cols-2">
        <Panel eyebrow="Pick progress" title="Operator pick progress" badge={pickTasks.length}>
          {pickTasks.length ? <ul className="divide-y divide-slate-100">{pickTasks.slice(0, 10).map((t) => (
            <li key={t._id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span className="min-w-0"><span className="block font-medium text-slate-900">{t.title}</span><span className="text-xs text-slate-500">{t.assignedTo?.name || "Unassigned"} · {t.status.replace(/-/g, " ")}</span></span>
              <Link to="/staff/team" className="shrink-0 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100">Open</Link>
            </li>
          ))}</ul> : <EmptyState label="No active pick tasks" height={140} />}
        </Panel>
        <DashboardQueue title="Approvals" items={data.pendingApprovals} empty="No warehouse approvals are pending." />
      </div>

      <div className="my-6">
        <Panel eyebrow="Actions" title="Jump to">
          <DashboardActions items={[
            { label: "Receiving expected", to: "/staff/grns", icon: "PackagePlus" },
            { label: "Operator pick progress", to: "/staff/team", icon: "Users" },
            { label: "Transfers in transit", to: "/staff/stock-transfers", icon: "Truck" },
            { label: "Return inspection", to: "/staff/returns", icon: "RotateCcw" },
          ]} />
        </Panel>
      </div>
    </>
  );
};

const WarehouseOperatorDashboard = ({ data, onRefresh }) => {
  const [busyTask, setBusyTask] = useState("");
  const [error, setError] = useState("");
  const work = safeObjects(data.roleData?.myWork);
  const updateTask = async (task, status) => {
    setBusyTask(task._id); setError("");
    try { await API.patch(`/tasks/${task._id}/status`, { status }); await onRefresh(); }
    catch (requestError) { setError(requestError.response?.data?.message || "Unable to update this work item."); }
    finally { setBusyTask(""); }
  };
  return (
    <div className="grid min-h-[65vh] gap-6 md:grid-cols-2">
      {["order-picking", "order-packing"].map((taskType) => {
        const title = taskType === "order-picking" ? "My pick list" : "My pack list";
        const tasks = work.filter((task) => task.taskType === taskType);
        const Icon = resolveIcon(taskType === "order-picking" ? "Package" : "ShoppingBag");
        return (
          <section key={taskType} className="overflow-hidden rounded-3xl border border-slate-200 bg-white p-6 shadow-[0_12px_32px_-22px_rgba(15,23,42,0.35)] sm:p-8">
            <div className="mb-6 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-lg shadow-emerald-500/25"><Icon className="h-7 w-7" /></div>
            <h2 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">{title}</h2>
            {error && <p role="alert" className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
            {tasks.length ? <ul className="mt-5 space-y-3">{tasks.map((task) => (
              <li key={task._id} className="rounded-2xl border border-slate-200 bg-slate-50/40 p-4">
                <p className="font-semibold text-slate-900">{task.relatedEntityNumber || task.title}</p>
                <p className="mt-1 text-xs text-slate-500">{task.status} {task.dueDate ? `· Due ${new Date(task.dueDate).toLocaleString()}` : ""}</p>
                <div className="mt-3 flex gap-2">
                  {task.status !== "in_progress" && task.status !== "in-progress" && <button type="button" disabled={busyTask === task._id} onClick={() => updateTask(task, "in_progress")} className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white transition hover:bg-emerald-700 disabled:opacity-50">Start</button>}
                  {(task.status === "in_progress" || task.status === "in-progress") && <button type="button" disabled={busyTask === task._id} onClick={() => updateTask(task, "done")} className="rounded-xl bg-blue-700 px-4 py-2 text-sm font-bold text-white transition hover:bg-blue-800 disabled:opacity-50">Done</button>}
                </div>
              </li>
            ))}</ul> : <p className="mt-4 text-slate-500">No assigned {taskType === "order-picking" ? "picking" : "packing"} work.</p>}
          </section>
        );
      })}
    </div>
  );
};

const DeliveryCoordinatorDashboard = ({ data }) => {
  const kpis = data?.kpis || {};
  const dispatch = safeObjects(data.workQueue);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">Delivery dispatch</h2><p className="mt-1 text-sm text-slate-500">Shipments to dispatch, active deliveries, and exceptions.</p></div>
      </div>
      <MetricCards roleKey="delivery-coordinator" data={data} keys={["shipmentsToDispatch", "outForDelivery", "failedDeliveries", "pendingCOD"]} />
      <div className="my-6 grid gap-6 lg:grid-cols-2">
        <Panel eyebrow="Queue" title="Dispatch work" badge={dispatch.length}>
          {dispatch.length ? <ul className="divide-y divide-slate-100">{dispatch.slice(0, 12).map((item, i) => (
            <li key={i} className="py-2.5 text-sm"><p className="font-medium text-slate-900">{item.label}</p><p className="text-xs text-slate-500">{item.action}</p></li>
          ))}</ul> : <EmptyChart label="No shipment work is waiting" height={160} />}
        </Panel>
        <Panel eyebrow="Remittances" title="Pending COD">
          <p className="text-3xl font-black text-slate-900">৳ {fmtInt(Number(kpis.pendingCOD?.value) || 0)}</p>
          <p className="mt-1 text-sm text-slate-500">Awaiting collection and reconciliation.</p>
          <div className="mt-4"><DashboardActions items={[{ label: "COD settlements", to: "/staff/cod-settlements" }, { label: "Shipments", to: "/staff/shipments" }]} /></div>
        </Panel>
      </div>
    </>
  );
};

const AccountantDashboard = ({ data, employee }) => {
  const analytics = useDashboardAnalytics({ employee });
  const kpis = data?.kpis || {};
  const totals = data.totals || {};
  const collected = Number(kpis.collectedPayments?.value) || 0;
  const pendingCOD = Number(kpis.pendingCOD?.value) || 0;
  const refunds = Number(kpis.openRefundRequests?.value) || 0;
  const cashTotal = collected + pendingCOD + refunds;
  const series = normalizeSeries(analytics?.series);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">Finance operations</h2><p className="mt-1 text-sm text-slate-500">Collections, COD, refunds, and margin summary.</p></div>
      </div>
      <MetricCards roleKey="accountant" data={data} keys={["collectedPayments", "paymentsToVerify", "pendingCOD", "openRefundRequests", "openExpenses"]} />
      <div className="my-6 grid gap-6 lg:grid-cols-2">
        <Panel eyebrow="Cash flow" title="Collections vs pending cash" badge={cashTotal ? `৳ ${fmtInt(cashTotal)}` : "No data"}>
          <Donut data={[{ label: "Collected", value: collected }, { label: "Pending COD", value: pendingCOD }, { label: "Refunds", value: refunds }]} centerLabel="Tracked cash" centerValue={compactish(cashTotal)} />
        </Panel>
        <Panel eyebrow="Margin" title="Profit summary">
          <div className="space-y-4">
            <Progress value={Number(totals.grossProfit) || 0} target={Math.max(Number(totals.grossSales) || 1, 1)} label="Gross profit vs sales" color="emerald" />
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">Net sales</p><p className="text-sm font-bold text-slate-900">৳{fmtInt(totals.netSales)}</p></div>
              <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">COGS</p><p className="text-sm font-bold text-rose-700">৳{fmtInt(totals.cogs)}</p></div>
              <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">Profit</p><p className="text-sm font-bold text-emerald-700">৳{fmtInt(totals.netProfit)}</p></div>
            </div>
          </div>
        </Panel>
      </div>
      <div className="my-6">
        <Panel eyebrow="Trend" title="Net sales &amp; COGS over time">
          {series.length > 1
            ? <AreaTrend data={series.slice(-12)} color="indigo" labels={series.slice(-12).map((s) => s.label)} height={260} />
            : <EmptyChart label="No financial movement in this period" height={260} />}
        </Panel>
      </div>
      <div className="my-6"><DashboardQueue title="Payments, settlements, refunds, and expenses" items={data.pendingApprovals} empty="No finance actions are pending." /></div>
      <div className="my-6"><Panel eyebrow="Actions" title="Jump to"><DashboardActions items={data.quickActions} /></Panel></div>
    </>
  );
};

const compactish = (n) => {
  const v = Number(n || 0);
  if (v >= 1e6) return `${(v / 1e6).toFixed(1)}M`;
  if (v >= 1e3) return `${(v / 1e3).toFixed(1)}k`;
  return fmtInt(v);
};

const CustomerSupportDashboard = ({ data }) => {
  const kpis = data?.kpis || {};
  const queue = safeObjects(data.workQueue);
  const ticketTypes = [
    { label: "Open tickets", value: Number(kpis.openTickets?.value) || 0 },
    { label: "Aging", value: Number(kpis.agingTickets?.value) || 0 },
    { label: "Waiting customer", value: Number(kpis.waitingCustomerTickets?.value) || 0 },
    { label: "Returns", value: Number(kpis.openReturns?.value) || 0 },
  ];
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">Customer Support Desk</h2><p className="mt-1 text-sm text-slate-600">Customer questions, order issues, returns, and warranty cases.</p></div>
      </div>
      <MetricCards roleKey="customer-support-agent" data={data} keys={["openTickets", "unassignedTickets", "agingTickets", "waitingCustomerTickets", "openReturns", "warrantyClaims"]} />
      <div className="my-6 grid gap-6 lg:grid-cols-2">
        <Panel eyebrow="Mix" title="Ticket load">
          <Donut data={ticketTypes.filter((t) => t.value > 0)} centerLabel="Open tickets" centerValue={fmtInt(Number(kpis.openTickets?.value) || 0)} />
        </Panel>
        <Panel eyebrow="Queue" title="Today's customer cases" badge={queue.length}>
          {queue.length ? <ul className="divide-y divide-slate-100">{queue.slice(0, 12).map((item, i) => (
            <li key={i} className="py-2.5 text-sm"><p className="font-medium text-slate-900">{item.label}</p><p className="text-xs text-slate-500">{item.action}</p></li>
          ))}</ul> : <EmptyChart label="No customer cases are waiting" height={160} />}
        </Panel>
      </div>
      <div className="my-6">
        <Panel eyebrow="Workflow" title="Your work, in order">
          <ol className="grid gap-3 sm:grid-cols-2">
            {[
              { n: "1", t: "Reply to customer", d: "Check new, unassigned, or overdue tickets; record the response and next step.", c: "bg-emerald-600" },
              { n: "2", t: "Help with the order", d: "Look up order and delivery status. Route delivery problems to the Delivery Coordinator.", c: "bg-sky-600" },
              { n: "3", t: "Route return or warranty", d: "Review the request and documents; send inspection to the responsible team.", c: "bg-violet-600" },
              { n: "4", t: "Escalate payments/refunds", d: "Collect customer details; pass refund approval or payout to Finance/Manager.", c: "bg-amber-600" },
            ].map((step) => (
              <li key={step.n} className="flex gap-3 rounded-2xl border border-slate-100 bg-slate-50/60 p-4">
                <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${step.c}`}>{step.n}</span>
                <span><span className="font-semibold text-slate-900">{step.t}</span><p className="mt-1 text-sm text-slate-600">{step.d}</p></span>
              </li>
            ))}
          </ol>
        </Panel>
      </div>
      <div className="my-6"><Panel eyebrow="Actions" title="Open a work queue"><DashboardActions items={[
        { label: "Support tickets", to: "/staff/support-tickets", icon: "Mail" },
        { label: "Return requests", to: "/staff/returns", icon: "RotateCcw" },
        { label: "Warranty claims", to: "/staff/warranty-claims", icon: "Shield" },
        { label: "Orders & delivery status", to: "/staff/orders", icon: "ShoppingBag" },
        { label: "Customer records", to: "/staff/customers", icon: "Users" },
      ]} /></Panel></div>
    </>
  );
};

const ProcurementDashboard = ({ data, employee }) => {
  const analytics = useDashboardAnalytics({ employee });
  const series = normalizeSeries(analytics?.series);
  const pipeline = safeObjects(data.workQueue);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">Procurement pipeline</h2><p className="mt-1 text-sm text-slate-500">Purchase requests, orders, and supplier actions.</p></div>
      </div>
      <MetricCards roleKey="procurement-manager" data={data} keys={["requestsToConvert", "pendingPOs", "overduePurchaseOrders", "supplierDues", "pendingGRNs"]} />
      <div className="my-6 grid gap-6 lg:grid-cols-2">
        <Panel eyebrow="Trend" title="Purchase-related trend">
          {series.length > 1
            ? <LineTrend data={series.slice(-12)} color="amber" labels={series.slice(-12).map((s) => s.label)} height={240} />
            : <EmptyChart label="No procurement trend in this period" height={240} />}
        </Panel>
        <Panel eyebrow="Queue" title="Requests &amp; supplier actions" badge={pipeline.length}>
          {pipeline.length ? <ul className="divide-y divide-slate-100">{pipeline.slice(0, 12).map((item, i) => (
            <li key={i} className="py-2.5 text-sm"><p className="font-medium text-slate-900">{item.label}</p><p className="text-xs text-slate-500">{item.action}</p></li>
          ))}</ul> : <EmptyChart label="No procurement work is queued" height={160} />}
        </Panel>
      </div>
      <div className="my-6"><Panel eyebrow="Actions" title="Jump to"><DashboardActions items={data.quickActions} /></Panel></div>
    </>
  );
};

const ProductManagerDashboard = ({ data, employee }) => {
  const analytics = useDashboardAnalytics({ employee });
  const series = normalizeSeries(analytics?.series);
  const pipeline = safeObjects(data.workQueue);
  const readiness = data.roleData?.productReadiness;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">Product readiness</h2><p className="mt-1 text-sm text-slate-500">Drafts, approvals, and catalog data gaps.</p></div>
      </div>
      <MetricCards roleKey="product-manager" data={data} keys={["draftProducts", "pendingProductApprovals", "missingProductData", "lowStock", "pendingPOs"]} />
      <div className="my-6 grid gap-6 lg:grid-cols-2">
        <Panel eyebrow="Readiness" title="Catalog data completeness">
          {readiness ? (
            <div className="space-y-4">
              <Progress value={Number(readiness.pendingProductApprovals) || 0} target={Math.max(Number(readiness.pendingProductApprovals) || 1, 1)} label="Pending approvals" color="indigo" />
              <Progress value={Number(readiness.missingCost) || 0} target={Math.max(Number(readiness.missingCost) || 1, 1)} label="Missing cost" color="amber" />
              <Progress value={Number(readiness.missingImage) || 0} target={Math.max(Number(readiness.missingImage) || 1, 1)} label="Missing images" color="rose" />
            </div>
          ) : <EmptyChart label="Readiness data unavailable" height={180} />}
        </Panel>
        <Panel eyebrow="Trend" title="Sales trend">
          {series.length > 1 ? <AreaTrend data={series.slice(-12)} color="sky" labels={series.slice(-12).map((s) => s.label)} height={240} /> : <EmptyChart label="No data in this period" height={240} />}
        </Panel>
      </div>
      <div className="my-6"><Panel eyebrow="Queue" title="Drafts &amp; catalog review" badge={pipeline.length}>
        {pipeline.length ? <ul className="divide-y divide-slate-100">{pipeline.slice(0, 12).map((item, i) => (
          <li key={i} className="py-2.5 text-sm"><p className="font-medium text-slate-900">{item.label}</p><p className="text-xs text-slate-500">{item.action}</p></li>
        ))}</ul> : <EmptyChart label="No product review work is queued" height={140} />}
      </Panel></div>
      <div className="my-6"><Panel eyebrow="Actions" title="Jump to"><DashboardActions items={data.quickActions} /></Panel></div>
    </>
  );
};

const MarketingDashboard = ({ data, employee }) => {
  const analytics = useDashboardAnalytics({ employee });
  const series = normalizeSeries(analytics?.series);
  const pipeline = safeObjects(data.workQueue);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">Campaign performance</h2><p className="mt-1 text-sm text-slate-500">Campaigns, coupons, and coupon activity.</p></div>
      </div>
      <MetricCards roleKey="marketing-manager" data={data} keys={["activeCampaigns", "coupons", "couponUsage"]} />
      <div className="my-6 grid gap-6 lg:grid-cols-2">
        <Panel eyebrow="Trend" title="Sales trend">
          {series.length > 1 ? <AreaTrend data={series.slice(-12)} color="violet" labels={series.slice(-12).map((s) => s.label)} height={240} /> : <EmptyChart label="No data in this period" height={240} />}
        </Panel>
        <Panel eyebrow="Queue" title="Campaigns &amp; coupon activity" badge={pipeline.length}>
          {pipeline.length ? <ul className="divide-y divide-slate-100">{pipeline.slice(0, 12).map((item, i) => (
            <li key={i} className="py-2.5 text-sm"><p className="font-medium text-slate-900">{item.label}</p><p className="text-xs text-slate-500">{item.action}</p></li>
          ))}</ul> : <EmptyChart label="No campaign work is queued" height={160} />}
        </Panel>
      </div>
      <div className="my-6"><Panel eyebrow="Actions" title="Jump to"><DashboardActions items={data.quickActions} /></Panel></div>
    </>
  );
};

const SalesRepresentativeDashboard = ({ data, employee }) => {
  const analytics = useDashboardAnalytics({ employee });
  const targets = normalizeTargets(analytics?.targets);
  const kpis = data?.kpis || {};
  const pipeline = safeObjects(data.workQueue);
  const mine = Number(kpis.myCustomers?.value) || 0;
  const followUps = Number(kpis.followUps?.value) || 0;
  const overdue = Number(kpis.overdueFollowUps?.value) || 0;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">My customers and sales</h2><p className="mt-1 text-sm text-slate-500">Your customers, follow-ups, and sales performance.</p></div>
      </div>
      <MetricCards roleKey="sales-representative" data={data} keys={["myCustomers", "followUps", "overdueFollowUps"]} />
      <div className="my-6 grid gap-6 lg:grid-cols-2">
        <Panel eyebrow="Targets" title="Top reps by revenue" badge={targets.length ? `${targets.length} reps` : "No data"}>
          {targets.length ? <BarCompare data={targets.slice(0, 8).map((t) => ({ label: t.name, value: t.revenue }))} color="sky" unit="৳ " height={250} horizontal /> : <EmptyChart label="No target data available" height={250} />}
        </Panel>
        <Panel eyebrow="Pipeline" title="Follow-up workload">
          <div className="space-y-4">
            <Progress value={Math.max(0, followUps - overdue)} target={Math.max(followUps, 1)} label="Open follow-ups" color="emerald" />
            <Progress value={overdue} target={Math.max(followUps, 1)} label="Overdue" color="rose" />
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">Customers</p><p className="text-sm font-bold text-slate-900">{fmtInt(mine)}</p></div>
              <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">Follow-ups</p><p className="text-sm font-bold text-slate-900">{fmtInt(followUps)}</p></div>
              <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">Overdue</p><p className="text-sm font-bold text-rose-700">{fmtInt(overdue)}</p></div>
            </div>
          </div>
        </Panel>
      </div>
      <div className="my-6"><Panel eyebrow="Queue" title="Follow-ups &amp; assigned customers" badge={pipeline.length}>
        {pipeline.length ? <ul className="divide-y divide-slate-100">{pipeline.slice(0, 12).map((item, i) => (
          <li key={i} className="py-2.5 text-sm"><p className="font-medium text-slate-900">{item.label}</p><p className="text-xs text-slate-500">{item.action}</p></li>
        ))}</ul> : <EmptyChart label="No follow-ups are queued" height={140} />}
      </Panel></div>
      <div className="my-6"><Panel eyebrow="Actions" title="Jump to"><DashboardActions items={data.quickActions} /></Panel></div>
    </>
  );
};

const BusinessOwnerDashboard = ({ data, employee }) => {
  const analytics = useDashboardAnalytics({ employee });
  const kpis = data?.kpis || {};
  const totals = data.totals || {};
  const series = normalizeSeries(analytics?.series);
  const revenue = Number(kpis.totalRevenue?.value) || Number(totals.netSales) || 0;
  const expenses = Number(kpis.totalExpenses?.value) || 0;
  const profit = revenue - expenses;
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">Business overview</h2><p className="mt-1 text-sm text-slate-500">Company revenue, expenses, and net position.</p></div>
      </div>
      <MetricCards roleKey="business" data={data} keys={["totalRevenue", "totalExpenses", "employees", "pendingApprovals", "pendingPurchases", "pendingRefunds"]} />
      <div className="my-6 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Panel eyebrow="Revenue" title="Revenue &amp; orders trend" badge={series.length ? `${series.length} points` : "No data"}>
          {series.length > 1
            ? <AreaTrend data={series.slice(-12)} color="emerald" labels={series.slice(-12).map((s) => s.label)} height={280} />
            : <EmptyChart label="No revenue trend in this period" height={280} />}
          <div className="mt-3 grid grid-cols-3 gap-3 text-center">
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">Revenue</p><p className="text-sm font-bold text-emerald-700">৳{fmtInt(revenue)}</p></div>
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">Expenses</p><p className="text-sm font-bold text-rose-700">৳{fmtInt(expenses)}</p></div>
            <div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] uppercase text-slate-400">Net</p><p className={`text-sm font-bold ${profit >= 0 ? "text-emerald-700" : "text-rose-700"}`}>৳{fmtInt(profit)}</p></div>
          </div>
        </Panel>
        <Panel eyebrow="Position" title="Profit margin">
          <div className="space-y-4">
            <Progress value={Math.max(0, profit)} target={Math.max(revenue, 1)} label="Net margin vs revenue" color={profit >= 0 ? "emerald" : "rose"} />
            <StackedBars
              segments={[
                { label: "Revenue", value: revenue },
                { label: "Expenses", value: expenses },
                { label: "Profit", value: Math.max(0, profit) },
              ]}
              height={120}
              unit="৳ "
            />
          </div>
        </Panel>
      </div>
      <div className="my-6 grid gap-6 lg:grid-cols-2">
        <Panel eyebrow="Approvals" title="Approvals inbox" badge={safeObjects(data.pendingApprovals).length}>
          {safeObjects(data.pendingApprovals).length ? <ul className="divide-y divide-slate-100">{safeObjects(data.pendingApprovals).slice(0, 10).map((item, i) => (
            <li key={i} className="py-2.5 text-sm"><p className="font-medium text-slate-900">{item.label || item.entity}</p><p className="text-xs text-slate-500">{item.action || item.status}</p></li>
          ))}</ul> : <EmptyChart label="No approvals are waiting" height={140} />}
        </Panel>
        <Panel eyebrow="Alerts" title="Business alerts" badge={safeObjects(data.alerts).length} tone="rose">
          {safeObjects(data.alerts).length ? <ul className="divide-y divide-slate-100">{safeObjects(data.alerts).slice(0, 10).map((item, i) => (
            <li key={i} className="py-2.5 text-sm"><p className="font-medium text-slate-900">{item.label}</p><p className="text-xs text-slate-500">{item.action || item.status}</p></li>
          ))}</ul> : <EmptyChart label="No active business alerts" height={140} />}
        </Panel>
      </div>
    </>
  );
};

const SuperAdminDashboard = ({ data, employee }) => {
  const analytics = useDashboardAnalytics({ employee });
  const series = normalizeSeries(analytics?.series);
  const setupActions = safeObjects(data.pendingApprovals);
  const systemAlerts = safeObjects(data.alerts);
  const quickActions = safeObjects(data.quickActions);
  return (
    <>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-2">
        <div><h2 className="text-xl font-black tracking-tight text-slate-900 sm:text-2xl">System setup and health</h2><p className="mt-1 text-sm text-slate-500">Network-wide orders, workforce, and setup actions.</p></div>
      </div>
      <MetricCards roleKey="admin" data={data} keys={["branches", "warehouses", "employees", "suspended"]} />
      <div className="my-6 grid gap-6 lg:grid-cols-[1.5fr_1fr]">
        <Panel eyebrow="System activity" title="Orders across the network" badge={series.length ? `${series.length} points` : "No data"}>
          {series.length > 1
            ? <AreaTrend data={series.slice(-12)} color="emerald" labels={series.slice(-12).map((s) => s.label)} height={280} />
            : <EmptyChart label="No order activity recorded yet" height={280} />}
        </Panel>
        <Panel eyebrow="Workforce health" title="Active vs suspended">
          <div className="grid gap-3 sm:grid-cols-2">
            <RingGauge value={Math.max(0, (Number(data.kpis?.employees?.value) || 0) - (Number(data.kpis?.suspended?.value) || 0))} total={Math.max(Number(data.kpis?.employees?.value) || 0, 1)} label="Active employees" sub="of total employee count" tone="emerald" />
            <RingGauge value={Number(data.kpis?.suspended?.value) || 0} total={Math.max(Number(data.kpis?.employees?.value) || 0, 1)} label="Suspended accounts" sub="need review" tone="rose" />
          </div>
        </Panel>
      </div>
      <div className="my-6 grid gap-6 lg:grid-cols-2">
        <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_12px_32px_-20px_rgba(15,23,42,0.35)]">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-indigo-50 via-white to-white px-5 py-4">
            <div><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-indigo-500">Setup actions</p><h3 className="mt-0.5 text-base font-bold text-slate-900">Review pending setup</h3></div>
            <span className="rounded-full bg-indigo-100 px-2.5 py-1 text-xs font-bold text-indigo-700">{setupActions.length}</span>
          </div>
          <div className="p-4">
            {setupActions.length ? <ul className="space-y-3">{setupActions.map((item, i) => (
              <li key={`${item.label || item.entity}-${i}`} className="flex items-center justify-between gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-3.5 transition hover:border-indigo-200 hover:bg-white hover:shadow-sm">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-indigo-500 to-blue-600 text-white"><List className="h-5 w-5" aria-hidden="true" /></span>
                  <div className="min-w-0"><p className="truncate text-sm font-semibold text-slate-900">{item.label || item.entity}</p><p className="truncate text-xs text-slate-500">{item.action || item.status || ""}</p></div>
                </div>
                {item.to && <Link to={item.to} className="shrink-0 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-emerald-600">Open</Link>}
              </li>
            ))}</ul> : <EmptyChart label="No setup actions are pending" height={140} />}
          </div>
        </section>
        <section className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_12px_32px_-20px_rgba(15,23,42,0.35)]">
          <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-rose-50 via-white to-white px-5 py-4">
            <div><p className="text-[11px] font-bold uppercase tracking-[0.16em] text-rose-500">System alerts</p><h3 className="mt-0.5 text-base font-bold text-slate-900">Needs attention</h3></div>
            <span className="rounded-full bg-rose-100 px-2.5 py-1 text-xs font-bold text-rose-700">{systemAlerts.length}</span>
          </div>
          <div className="p-4">
            {systemAlerts.length ? <div className="grid gap-3 sm:grid-cols-2">{systemAlerts.map((alert, i) => {
              const high = alert.severity === "high";
              return (
                <Link key={`${alert.label}-${i}`} to={alert.to || "#"} onClick={(e) => { if (!alert.to) e.preventDefault(); }} className={`group rounded-2xl border p-4 transition hover:-translate-y-0.5 hover:shadow-md ${high ? "border-rose-200 bg-gradient-to-br from-rose-50 to-white" : "border-slate-200 bg-gradient-to-br from-slate-50 to-white"}`}>
                  <div className="flex items-start justify-between gap-2"><p className={`text-sm font-semibold ${high ? "text-rose-800" : "text-slate-800"}`}>{alert.label}</p><span className={`h-2.5 w-2.5 shrink-0 rounded-full ${high ? "bg-rose-500" : "bg-emerald-500"}`} /></div>
                  <p className={`mt-2 text-2xl font-black ${high ? "text-rose-700" : "text-slate-900"}`}>{fmtInt(alert.value)}</p>
                  {alert.to && <span className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 group-hover:underline">View details <ChevronRight className="h-3 w-3" /></span>}
                </Link>
              );
            })}</div> : <EmptyChart label="No system alerts" height={140} />}
          </div>
        </section>
      </div>
      {quickActions.length > 0 && (
        <div className="my-6">
          <Panel eyebrow="Quick actions" title="Jump to admin tools">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {quickActions.map((item, i) => { const Icon = resolveIcon(item.icon || "LayoutDashboard"); return (
                <Link key={`${item.label}-${i}`} to={item.to || "#"} onClick={(e) => { if (!item.to) e.preventDefault(); }} className="group flex items-center gap-3 rounded-2xl border border-slate-200 bg-gradient-to-br from-white to-slate-50 p-4 transition hover:-translate-y-0.5 hover:border-emerald-300 hover:shadow-md">
                  <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-emerald-400 to-teal-600 text-white"><Icon className="h-5 w-5" aria-hidden="true" /></span>
                  <span className="min-w-0"><span className="block truncate text-sm font-semibold text-slate-900">{item.label}</span><span className="block text-xs text-slate-500">Open module</span></span>
                </Link>
              ); })}
            </div>
          </Panel>
        </div>
      )}
    </>
  );
};

const ROLE_DASHBOARDS = {
  admin: SuperAdminDashboard,
  "business-owner": BusinessOwnerDashboard,
  "branch-manager": BranchManagerDashboard,
  "operations-manager": OperationsManagerDashboard,
  "warehouse-manager": WarehouseManagerDashboard,
  "warehouse-operator": WarehouseOperatorDashboard,
  "delivery-coordinator": DeliveryCoordinatorDashboard,
  accountant: AccountantDashboard,
  "customer-support-agent": CustomerSupportDashboard,
  "procurement-manager": ProcurementDashboard,
  "product-manager": ProductManagerDashboard,
  "marketing-manager": MarketingDashboard,
  "sales-representative": SalesRepresentativeDashboard,
};

export function StaffDashboardContent({ employee, data, loading, error, onRefresh }) {
  const role = employee?.role || "staff";
  const scope = data?.scope || {};

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-slate-600">Loading your {role} dashboard...</p>
      </div>
    );
  }
  if (error) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-rose-500" />
        <h2 className="mb-2 text-lg font-bold text-slate-900">Unable to load dashboard</h2>
        <p className="mb-6 text-slate-500">{error}</p>
        <button onClick={onRefresh} className="rounded-xl bg-[#0b132b] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#111827]">Try again</button>
      </div>
    );
  }
  if (!data) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><p className="text-slate-600">No dashboard data available.</p></div>;
  }

  const Dashboard = ROLE_DASHBOARDS[role] || ProductManagerDashboard;
  const roleTitle = role.replace(/\b\w/g, (c) => c.toUpperCase());
  const lastUpdated = data.generatedAt || data.generated_at || data.lastUpdated || data.last_updated || null;

  return (
    <div className="min-h-screen bg-[#f5f7f8] px-3 py-4 sm:px-5 sm:py-6 lg:px-8">
      <div className="mx-auto max-w-[1500px]">
        <header className="mb-6 rounded-2xl border-slate-200 bg-white px-5 py-5 shadow-sm sm:px-6">
          <div aria-hidden="true" className="pointer-events-none absolute -right-16 -top-16 h-52 w-52 rounded-full bg-emerald-500/20 blur-2xl" />
          <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 right-24 h-48 w-48 rounded-full bg-sky-500/15 blur-2xl" />
          <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 bottom-0 h-px bg-gradient-to-r from-transparent via-emerald-400/50 to-transparent" />
          <div className="relative flex flex-wrap items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-[0.2em] text-emerald-300"><Sparkles className="h-3.5 w-3.5" aria-hidden="true" /> Dashboard</p>
              <h1 className="mt-1.5 text-2xl font-black tracking-tight sm:text-3xl">{roleTitle} Workspace</h1>
              <p className="mt-1 text-sm text-slate-300">Welcome back, {employee?.name || "there"}. {scope.assignmentRequired ? "No active assignment is configured." : "Here is your live business overview."}</p>
              <div className="mt-3 flex flex-wrap items-center gap-2 text-[11px] text-slate-400">
                <span className="rounded-full bg-white/10 px-2 py-0.5 font-medium text-slate-200">{employee?.role || "Staff"}</span>
                {lastUpdated && <span className="inline-flex items-center gap-1"><Clock className="h-3 w-3" aria-hidden="true" /> Updated {new Date(lastUpdated).toLocaleString()}</span>}
              </div>
            </div>
            <button onClick={onRefresh} className="flex shrink-0 items-center gap-2 rounded-xl border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"><RefreshCw className="h-4 w-4" /> Refresh</button>
          </div>
        </header>

        {scope.assignmentRequired && <div className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">Ask an administrator to configure your branch, region, or warehouse assignment.</div>}
        {data.totals?.costWarning && <div role="alert" className="mb-5 rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{data.totals.costWarning}</div>}
        <Dashboard data={data} onRefresh={onRefresh} employee={employee} />
      </div>
    </div>
  );
}

export default function StaffDashboard() {
  const { employee } = useWorkspace();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const res = await API.get("/staff/dashboard");
      const payload = res.data?.data ?? res.data;
      setData(payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {});
    } catch (err) {
      const status = err.response?.status;
      if (status === 403) setError("You do not have permission to view this dashboard.");
      else if (status === 401) setError("Session expired. Please log in again.");
      else if (!err.response) setError("Cannot reach the server. Check that the backend is running, then try again.");
      else setError(err.response?.data?.message || "Unable to load dashboard.");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { loadDashboard(); }, [loadDashboard]);

  return <StaffDashboardContent employee={employee} data={data} loading={loading} error={error} onRefresh={loadDashboard} />;
}