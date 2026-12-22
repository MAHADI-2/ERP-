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
  MetricSparkline,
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
    card: "border-emerald-200/70 from-emerald-100 via-emerald-50 to-white",
    accent: "from-emerald-500 to-teal-500 shadow-emerald-500/30",
    iconTile: "bg-white/70 text-emerald-600 ring-1 ring-emerald-100",
    chip: "bg-emerald-100/70 text-emerald-700 ring-emerald-200",
    link: "text-emerald-700",
    hover: "hover:border-emerald-300 hover:shadow-emerald-200/60",
  },
  sky: {
    card: "border-sky-200/70 from-sky-100 via-sky-50 to-white",
    accent: "from-sky-500 to-cyan-500 shadow-sky-500/30",
    iconTile: "bg-white/70 text-sky-600 ring-1 ring-sky-100",
    chip: "bg-sky-100/70 text-sky-700 ring-sky-200",
    link: "text-sky-700",
    hover: "hover:border-sky-300 hover:shadow-sky-200/60",
  },
  indigo: {
    card: "border-indigo-200/70 from-indigo-100 via-indigo-50 to-white",
    accent: "from-indigo-500 to-violet-600 shadow-indigo-500/30",
    iconTile: "bg-white/70 text-indigo-600 ring-1 ring-indigo-100",
    chip: "bg-indigo-100/70 text-indigo-700 ring-indigo-200",
    link: "text-indigo-700",
    hover: "hover:border-indigo-300 hover:shadow-indigo-200/60",
  },
  violet: {
    card: "border-violet-200/70 from-violet-100 via-violet-50 to-white",
    accent: "from-violet-500 to-fuchsia-600 shadow-violet-500/30",
    iconTile: "bg-white/70 text-violet-600 ring-1 ring-violet-100",
    chip: "bg-violet-100/70 text-violet-700 ring-violet-200",
    link: "text-violet-700",
    hover: "hover:border-violet-300 hover:shadow-violet-200/60",
  },
  amber: {
    card: "border-amber-200/70 from-amber-100 via-amber-50 to-white",
    accent: "from-amber-500 to-orange-500 shadow-amber-500/30",
    iconTile: "bg-white/70 text-amber-600 ring-1 ring-amber-100",
    chip: "bg-amber-100/70 text-amber-700 ring-amber-200",
    link: "text-amber-700",
    hover: "hover:border-amber-300 hover:shadow-amber-200/60",
  },
  orange: {
    card: "border-orange-200/70 from-orange-100 via-orange-50 to-white",
    accent: "from-orange-500 to-rose-500 shadow-orange-500/30",
    iconTile: "bg-white/70 text-orange-600 ring-1 ring-orange-100",
    chip: "bg-orange-100/70 text-orange-700 ring-orange-200",
    link: "text-orange-700",
    hover: "hover:border-orange-300 hover:shadow-orange-200/60",
  },
  rose: {
    card: "border-rose-200/70 from-rose-100 via-rose-50 to-white",
    accent: "from-rose-500 to-red-500 shadow-rose-500/30",
    iconTile: "bg-white/70 text-rose-600 ring-1 ring-rose-100",
    chip: "bg-rose-100/70 text-rose-700 ring-rose-200",
    link: "text-rose-700",
    hover: "hover:border-rose-300 hover:shadow-rose-200/60",
  },
  teal: {
    card: "border-teal-200/70 from-teal-100 via-teal-50 to-white",
    accent: "from-teal-500 to-emerald-600 shadow-teal-500/30",
    iconTile: "bg-white/70 text-teal-600 ring-1 ring-teal-100",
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

const KpiTile = ({ label, value, to, toneName = "emerald", icon = "LayoutDashboard" }) => {
  const t = kpiTone(toneName);
  const Icon = resolveIcon(icon);
  const card = (
    <div className={`group relative h-full overflow-hidden rounded-2xl border bg-gradient-to-br ${t.card} p-4 shadow-[0_10px_26px_-22px_rgba(15,23,42,0.5)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_34px_-22px_rgba(15,23,42,0.4)] ${t.hover}`}>
      <div className={`flex items-center gap-3`}>
        <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl shadow-sm transition duration-200 group-hover:scale-105 ${t.iconTile}`}>
          <Icon className="h-5 w-5" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="truncate text-[11px] font-semibold uppercase leading-tight tracking-[0.1em] text-slate-500">{label}</p>
          <p className="mt-1 text-2xl font-black leading-none tracking-tight text-slate-900 sm:text-[1.65rem]">{value}</p>
        </div>
      </div>
      <div className="mt-3 flex items-center justify-between gap-2">
        {to ? (
          <Link to={to} className={`inline-flex items-center gap-1 text-[11px] font-semibold ${t.link} transition group-hover:gap-1.5`}>View details <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
        ) : <span />}
        <span aria-hidden="true" className={`h-8 w-16 rounded-br-xl border-b-2 border-r-2 opacity-40 transition group-hover:opacity-70 ${t.link}`} style={{ borderBottomRightRadius: "1.25rem" }} />
      </div>
    </div>
  );
  return to ? <Link to={to} className="block h-full rounded-2xl outline-none">{card}</Link> : card;
};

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
  pendingOrders: "ShoppingBag", unassignedOrders: "Inbox", delayedOrders: "Timer", failedDeliveries: "ShieldAlert",
  shipmentsToDispatch: "Truck", escalatedItems: "Flag", pendingOperationalReviews: "ClipboardList",
  warehouseWorkload: "Boxes", deliveryCoordinatorWorkload: "MapPin",
  teamToday: "Users", teamAttendance: "UserCheck", stuckWork: "AlertTriangle", overdueExecution: "CalendarClock",
  todayRevenue: "Wallet", todayOrders: "ShoppingBag", branchSales: "TrendingUp", branchProfitLoss: "Percent",
  pendingReviews: "FileText", escalatedWork: "Flag", expensesToApprove: "Receipt", purchaseRequestsToApprove: "ClipboardList",
  outForDelivery: "Truck", pendingCOD: "Banknote",
  collectedPayments: "CreditCard", paymentsToVerify: "Receipt", openRefundRequests: "RotateCcw", openExpenses: "Banknote",
  openTickets: "Inbox", unassignedTickets: "Mail", agingTickets: "Timer", waitingCustomerTickets: "Clock",
  openReturns: "Undo2", warrantyClaims: "Shield",
  requestsToConvert: "ClipboardList", pendingPOs: "PackagePlus", overduePurchaseOrders: "CalendarClock",
  supplierDues: "Receipt", pendingGRNs: "Layers",
  draftProducts: "FileText", pendingProductApprovals: "CheckCheck", missingProductData: "AlertTriangle", lowStock: "Boxes",
  activeCampaigns: "Megaphone", coupons: "Layers", couponUsage: "Percent",
  myCustomers: "UserPlus", followUps: "Clock", overdueFollowUps: "CalendarClock",
  totalRevenue: "TrendingUp", totalExpenses: "Receipt", employees: "Users", pendingApprovals: "CheckCheck",
  pendingPurchases: "PackagePlus", pendingRefunds: "RotateCcw",
  branches: "Building2", warehouses: "Boxes", suspended: "XCircle",
  stockValue: "Wallet", lowStock: "Boxes", outOfStock: "AlertTriangle",
};

const HERO_TONES = ["sky", "emerald", "orange", "violet"];
const REST_TONES = ["indigo", "violet", "teal", "orange"];

const MetricCards = ({ data, keys, roleKey = "" }) => {
  const kpis = data?.kpis && typeof data.kpis === "object" ? data.kpis : {};
  const view = ROLE_KPI_VIEW[roleKey] || {};
  const present = keys.filter((key) => kpis[key]);
  const heroKeys = (view.hero && view.hero.length ? view.hero : present.slice(0, 4)).filter((key) => present.includes(key)).slice(0, 4);
  const ordered = [...heroKeys, ...present.filter((key) => !heroKeys.includes(key))];
  const heroTone = (key) => HERO_TONES[heroKeys.indexOf(key)] || "sky";
  const restTone = (key) => REST_TONES[Math.max(0, present.indexOf(key) - heroKeys.length) % REST_TONES.length];
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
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
  violet: { eyebrow: "text-violet-600", badge: "bg-violet-50 text-violet-700 ring-violet-200" },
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

/* ════════════════════════════════════════════════════════════════════
   SHARED LAYOUT COMPONENTS
   ════════════════════════════════════════════════════════════════════ */

const ROLE_COLORS = {
  admin: "indigo",
  "business-owner": "emerald",
  "branch-manager": "sky",
  "operations-manager": "amber",
  "warehouse-manager": "violet",
  "warehouse-operator": "teal",
  "delivery-coordinator": "orange",
  accountant: "rose",
  "customer-support-agent": "emerald",
  "procurement-manager": "sky",
  "product-manager": "indigo",
  "marketing-manager": "violet",
  "sales-representative": "sky",
};

const ROLE_ICONS = {
  admin: "LayoutDashboard",
  "business-owner": "TrendingUp",
  "branch-manager": "Users",
  "operations-manager": "Truck",
  "warehouse-manager": "Package",
  "warehouse-operator": "ShoppingBag",
  "delivery-coordinator": "Truck",
  accountant: "CreditCard",
  "customer-support-agent": "Mail",
  "procurement-manager": "ClipboardList",
  "product-manager": "FileText",
  "marketing-manager": "Megaphone",
  "sales-representative": "UserPlus",
};

const ROLE_SUBTITLES = {
  admin: "Network-wide orders, workforce, and setup actions.",
  "business-owner": "Company revenue, expenses, and net position.",
  "branch-manager": "Sales movement, attendance, and operational workload for your branch.",
  "operations-manager": "Order flow, SLA breaches, and dispatch workload in one view.",
  "warehouse-manager": "Stock position, valuation, and fulfillment throughput for your warehouses.",
  "warehouse-operator": "Your picking and packing tasks for today.",
  "delivery-coordinator": "Shipments to dispatch, active deliveries, and exceptions.",
  accountant: "Collections, COD, refunds, and margin summary.",
  "customer-support-agent": "Customer questions, order issues, returns, and warranty cases.",
  "procurement-manager": "Purchase requests, orders, and supplier actions.",
  "product-manager": "Drafts, approvals, and catalog data gaps.",
  "marketing-manager": "Campaigns, coupons, and coupon activity.",
  "sales-representative": "Your customers, follow-ups, and sales performance.",
};

const RoleHeader = ({ roleLabel, onRefresh }) => {
  const toneName = ROLE_COLORS[roleLabel] || "emerald";
  const IconName = ROLE_ICONS[roleLabel] || "LayoutDashboard";
  const Icon = resolveIcon(IconName);
  const t = kpiTone(toneName);
  const subtitle = ROLE_SUBTITLES[roleLabel] || "Live overview of your workspace.";
  return (
    <header className="mb-6 rounded-2xl border border-slate-200/80 bg-white px-5 py-5 shadow-sm sm:px-6">
      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className={`inline-flex items-center gap-2 rounded-full bg-emerald-50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-600 ring-1 ring-emerald-100`}>
            <Icon className="h-3 w-3" aria-hidden="true" /> {roleLabel} Dashboard
          </div>
          <p className="mt-1.5 text-sm text-slate-500">{subtitle}</p>
        </div>
        <button onClick={onRefresh} className={`flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700 ${t.link}`}>
          <RefreshCw className="h-4 w-4" aria-hidden="true" /> Refresh
        </button>
      </div>
    </header>
  );
};

const MetricGrid = ({ data, roleKey, keys }) => {
  const kpis = data?.kpis && typeof data.kpis === "object" ? data.kpis : {};
  const view = ROLE_KPI_VIEW[roleKey] || {};
  const present = keys.filter((key) => kpis[key]);
  const heroKeys = (view.hero && view.hero.length ? view.hero : present.slice(0, 4)).filter((key) => present.includes(key)).slice(0, 4);
  const ordered = [...heroKeys, ...present.filter((key) => !heroKeys.includes(key))];

  return (
    <>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {heroKeys.map((key) => {
          const val = kpis[key];
          const Icon = resolveIcon(KPI_ICON[key] || metricIcon(key, val.label));
          const t = kpiTone(HERO_TONES[heroKeys.indexOf(key)]);
          return (
            <div key={key} className={`relative h-full overflow-hidden rounded-2xl border bg-gradient-to-br ${t.card} p-4 shadow-[0_10px_26px_-22px_rgba(15,23,42,0.5)]`}>
              <div className="flex items-center gap-3">
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl shadow-sm ${t.iconTile}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-semibold uppercase leading-tight tracking-[0.1em] text-slate-500">{val.label}</p>
                  <p className="mt-1 text-2xl font-black leading-none tracking-tight text-slate-900 sm:text-[1.65rem]">{fmtInt(val.value)}</p>
                </div>
              </div>
              <div className="mt-3 flex items-center justify-between gap-2">
                {val.to ? (
                  <Link to={val.to} className={`inline-flex items-center gap-1 text-[11px] font-semibold ${t.link} transition group-hover:gap-1.5`}>View details <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" /></Link>
                ) : <span />}
                <span aria-hidden="true" className={`h-8 w-16 rounded-br-xl border-b-2 border-r-2 opacity-40 transition ${t.link}`} style={{ borderBottomRightRadius: "1.25rem" }} />
              </div>
            </div>
          );
        })}
      </div>

      {ordered.slice(heroKeys.length).length > 0 && (
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {ordered.slice(heroKeys.length).map((key) => {
            const val = kpis[key];
            const Icon = resolveIcon(KPI_ICON[key] || metricIcon(key, val.label));
            return (
              <div key={key} className="relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-4 shadow-sm">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-600 ring-1 ring-indigo-100">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate text-[10px] font-semibold uppercase leading-tight tracking-[0.1em] text-slate-500">{val.label}</p>
                    <p className="mt-1 text-xl font-black leading-none tracking-tight text-slate-900">{fmtInt(val.value)}</p>
                  </div>
                </div>
                {val.to && (
                  <div className="mt-2"><Link to={val.to} className="text-[10px] font-semibold text-indigo-600 hover:underline">View details</Link></div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </>
  );
};

const ChartRow = ({ areaData, areaLabels, areaColor, areaHeight, donutData, donutLabel, donutValue }) => {
  const hasArea = areaData && areaData.length > 0 && areaData.some((d) => Number(d.value || 0) > 0);
  const hasDonut = donutData && donutData.length > 0 && donutData.some((d) => Number(d.value || 0) > 0);

  return (
    <div className="my-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_12px_32px_-20px_rgba(15,23,42,0.3)] p-4 sm:p-5">
        {hasArea ? (
          <AreaTrend data={areaData} color={areaColor || "emerald"} labels={areaLabels} height={areaHeight || 280} />
        ) : (
          <EmptyChart label="No trend data available for this period" height={areaHeight || 280} />
        )}
      </div>
      <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_12px_32px_-20px_rgba(15,23,42,0.3)] p-4 sm:p-5">
        {hasDonut ? (
          <Donut data={donutData} centerLabel={donutLabel || ""} centerValue={donutValue || ""} size={200} thickness={26} />
        ) : (
          <EmptyChart label="No distribution data available" height={200} />
        )}
      </div>
    </div>
  );
};

const SideLayout = ({ listTitle, listItems, listEmptyLabel, alertCount, alertLabel, alertSub, alertTone = "emerald" }) => {
  const isRose = alertTone === "rose";
  return (
    <div className="my-6 grid gap-6 lg:grid-cols-[2fr_1fr]">
      <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_12px_32px_-20px_rgba(15,23,42,0.3)] p-4 sm:p-5">
        {listTitle && (
          <div className="mb-3 flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50 via-white to-white px-3 py-2">
            <span className={`text-[10px] font-bold uppercase tracking-wider ${isRose ? "text-rose-600" : "text-emerald-600"}`}>{listTitle}</span>
          </div>
        )}
        {listItems.length > 0 ? (
          <ul className="divide-y divide-slate-100">
            {listItems.slice(0, 8).map((item, i) => {
              const pct = item.progress != null ? Math.min(100, Math.max(0, Number(item.progress))) : 60;
              return (
                <li key={item._id || `${item.label}-${i}`} className="py-3 text-sm">
                  <div className="flex items-center justify-between gap-3 mb-1.5">
                    <span className="truncate font-medium text-slate-900">{item.label || item.entity}</span>
                    <span className={`text-xs font-medium ${isRose ? "text-rose-600" : "text-emerald-600"}`}>{item.value ?? ""}</span>
                  </div>
                  <div className="h-1 w-full overflow-hidden rounded-full bg-slate-100">
                    <div className="h-full rounded-full bg-gradient-to-r from-emerald-400 to-teal-500" style={{ width: `${pct}%` }} />
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="h-32 flex items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center">
            <span className="text-xs font-medium text-slate-400">{listEmptyLabel || "No items"}</span>
          </div>
        )}
      </div>
      <div className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_12px_32px_-20px_rgba(15,23,42,0.3)] p-4 sm:p-5">
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 bg-gradient-to-r from-slate-50 via-white to-white px-3 py-2">
          <span className={`text-[10px] font-bold uppercase tracking-wider ${isRose ? "text-rose-600" : "text-emerald-600"}`}>{alertLabel || "Alerts"}</span>
          <span className={`text-2xl font-black ${alertCount === 0 ? "text-emerald-700" : "text-slate-900"}`}>{alertCount}</span>
        </div>
        <div className="mt-4 p-4 rounded-2xl border border-slate-100 bg-slate-50/60">
          {alertCount === 0 ? (
            <p className="text-sm text-emerald-700">All systems operational</p>
          ) : (
            <p className="text-sm text-slate-700">{alertCount} item{alertCount !== 1 ? "s" : ""} need attention</p>
          )}
          {alertSub && <p className="mt-1 text-[11px] text-slate-500">{alertSub}</p>}
        </div>
      </div>
    </div>
  );
};

const BottomGrid = ({ children }) => (
  <div className="my-6 grid gap-6 lg:grid-cols-2">{children}</div>
);

/* ════════════════════════════════════════════════════════════════════
   ROLE DASHBOARDS
   ════════════════════════════════════════════════════════════════════ */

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

  return (
    <>

      <MetricCards roleKey="operations-manager" data={data} keys={["pendingOrders", "unassignedOrders", "delayedOrders", "failedDeliveries", "shipmentsToDispatch", "escalatedItems", "pendingOperationalReviews", "warehouseWorkload", "deliveryCoordinatorWorkload"]} />

      <ChartRow
        areaData={[]}
        areaLabels={[]}
        areaColor="sky"
        donutData={[
          { label: "On time", value: Math.max(0, ordersTotal - delayed.length - failed.length) },
          { label: "Delayed", value: delayed.length },
          { label: "Failed", value: failed.length },
        ]}
        donutLabel="Order SLA"
        donutValue={fmtInt(ordersTotal)}
      />

      <SideLayout
        listTitle="Unassigned orders"
        listItems={unassigned.map((o) => ({ _id: o._id, label: o.orderNumber, value: o.orderStatus, progress: 40 }))}
        listEmptyLabel="No unassigned orders"
        alertCount={slaAtRisk}
        alertLabel="SLA at risk"
        alertSub="Delayed · failed · escalated"
        alertTone="rose"
      />

      <BottomGrid>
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
          <div className="space-y-3">
            {warehouseLoad.map((m) => {
              const pct = loadTotal ? Math.min(100, Math.round((Number(m.openTasks || 0) / loadTotal) * 100)) : 0;
              return (
                <div key={m._id} className="group">
                  <div className="flex items-center justify-between gap-3 mb-1.5">
                    <span className="truncate text-sm font-medium text-slate-900">{m.name} · operator</span>
                    <span className="text-xs font-bold text-indigo-600">{m.openTasks} open</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 group-hover:bg-slate-200 transition">
                    <div className="h-full rounded-full bg-gradient-to-r from-indigo-400 to-teal-500 shadow-[0_0_12px_rgba(79,70,229,0.35)]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
            {coordLoad.map((m) => {
              const pct = loadTotal ? Math.min(100, Math.round((Number(m.openTasks || 0) / loadTotal) * 100)) : 0;
              return (
                <div key={m._id} className="group">
                  <div className="flex items-center justify-between gap-3 mb-1.5">
                    <span className="truncate text-sm font-medium text-slate-900">{m.name} · coordinator</span>
                    <span className="text-xs font-bold text-sky-600">{m.openTasks} open</span>
                  </div>
                  <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 group-hover:bg-slate-200 transition">
                    <div className="h-full rounded-full bg-gradient-to-r from-sky-400 to-cyan-500 shadow-[0_0_12px_rgba(14,165,233,0.35)]" style={{ width: `${pct}%` }} />
                  </div>
                </div>
              );
            })}
            {warehouseLoad.length === 0 && coordLoad.length === 0 && (
              <div className="h-32 flex items-center justify-center rounded-xl border border-dashed border-slate-200 bg-slate-50/60 text-center">
                <span className="text-xs font-medium text-slate-400">No workload data available</span>
              </div>
            )}
          </div>
        </Panel>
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
        <Panel tone="rose" eyebrow="Exceptions" title="Failed deliveries — decide & record a reason" badge={failed.length}>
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
        <div className="lg:col-span-2">
          <Panel tone="amber" eyebrow="Attention" title="Escalated work" badge={escalated.length}>
            {escalated.length ? <ul className="divide-y divide-slate-100">{escalated.slice(0, 8).map((item) => (
              <li key={item._id} className="py-2.5"><p className="text-sm font-medium text-slate-900">{item.title}</p><p className="text-xs text-slate-500">{item.taskNumber} · {item.assignedTo?.name || "Unassigned"}</p></li>
            ))}</ul> : <EmptyChart label="No escalated tasks" height={120} />}
          </Panel>
        </div>
        <Panel tone="violet" eyebrow="Reviews" title="Pending operational reviews" badge={kpiVal("pendingOperationalReviews")}>
          <EmptyChart label="No submitted work awaiting your review" height={160} />
        </Panel>
      </BottomGrid>

      {(actionError || actionMessage) && (
        <div className="mb-4 flex flex-wrap items-center gap-2">
          {actionError && <p role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{actionError}</p>}
          {actionMessage && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{actionMessage}</p>}
        </div>
      )}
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

      <MetricCards roleKey="branch-manager" data={data} keys={["teamToday", "teamAttendance", "stuckWork", "overdueExecution", "todayRevenue", "todayOrders", "branchSales", "branchProfitLoss", "pendingReviews", "escalatedWork", "expensesToApprove", "purchaseRequestsToApprove"]} />

      <ChartRow
        areaData={series.slice(-12)}
        areaLabels={series.slice(-12).map((s) => s.label)}
        areaColor="emerald"
        donutData={[
          { label: "Checked in", value: checkedIn },
          { label: "Not checked in", value: Math.max(0, teamTotal - checkedIn) },
        ]}
        donutLabel="Attendance"
        donutValue={fmtInt(teamTotal)}
      />

      <SideLayout
        listTitle="Team roster"
        listItems={teamRoster.map((m) => ({ _id: m._id, label: m.name, value: m.role, progress: m.attendance?.checkedIn ? 100 : 0 }))}
        listEmptyLabel="Team attendance is unavailable until a branch team is assigned."
        alertCount={Number(kpis.stuckWork?.value) || 0}
        alertLabel="Stuck work"
        alertSub="Needs manager action"
        alertTone="rose"
      />

      <BottomGrid>
        <Panel eyebrow="Approvals" title="Expenses & reviews to approve" badge={safeObjects(data.pendingApprovals).length}>
          {safeObjects(data.pendingApprovals).length ? <ul className="divide-y divide-slate-100">{safeObjects(data.pendingApprovals).slice(0, 8).map((item, i) => (
            <li key={i} className="py-2.5 text-sm"><p className="font-medium text-slate-900">{item.label || item.entity}</p><p className="text-xs text-slate-500">{item.action || item.status}</p></li>
          ))}</ul> : <EmptyChart label="No branch approvals are pending" height={140} />}
        </Panel>
        <Panel eyebrow="Alerts" title="Stuck work & escalations" badge={safeObjects(data.alerts).length} tone="rose">
          {safeObjects(data.alerts).length ? <ul className="divide-y divide-slate-100">{safeObjects(data.alerts).slice(0, 8).map((item, i) => (
            <li key={i} className="py-2.5 text-sm"><p className="font-medium text-slate-900">{item.label || item.entity}</p><p className="text-xs text-slate-500">{item.action || item.status}</p></li>
          ))}</ul> : <EmptyChart label="No branch alerts" height={140} />}
        </Panel>
        <div className="lg:col-span-2">
          <Panel eyebrow="Actions" title="Jump to">
            <DashboardActions items={[
              { label: "Open team workload", to: "/staff/team", icon: "Users" },
              { label: "Review expenses", to: "/staff/expenses", icon: "Banknote" },
              { label: "Branch sales", to: "/staff/orders", icon: "TrendingUp" },
            ]} />
          </Panel>
        </div>
      </BottomGrid>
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

      <MetricCards roleKey="warehouse-manager" data={data} keys={["stockValue", "lowStock", "outOfStock", "pendingGRNs", "pendingGRNs"]} />

      <ChartRow
        areaData={[]}
        areaLabels={[]}
        areaColor="emerald"
        donutData={stockSegments.filter((s) => s.value > 0)}
        donutLabel="Physical units"
        donutValue={fmtInt(donutTotal)}
      />

      <SideLayout
        listTitle="Fulfillment tasks"
        listItems={fulfillmentTasks.map((t) => ({ _id: t._id, label: t.relatedEntityNumber ? `Order ${t.relatedEntityNumber}` : t.title, value: t.status.replace(/-/g, " "), progress: t.status === "done" ? 100 : t.status === "in_progress" ? 50 : 0 }))}
        listEmptyLabel="No orders are waiting for warehouse fulfillment"
        alertCount={Number(inventory.lowStockCount) || 0}
        alertLabel="Low stock"
        alertSub="Products need replenishment"
        alertTone="amber"
      />

      <BottomGrid>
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
        <Panel eyebrow="Pick progress" title="Operator pick progress" badge={pickTasks.length}>
          {pickTasks.length ? <ul className="divide-y divide-slate-100">{pickTasks.slice(0, 10).map((t) => (
            <li key={t._id} className="flex items-center justify-between gap-3 py-2.5 text-sm">
              <span className="min-w-0"><span className="block font-medium text-slate-900">{t.title}</span><span className="text-xs text-slate-500">{t.assignedTo?.name || "Unassigned"} · {t.status.replace(/-/g, " ")}</span></span>
              <Link to="/staff/team" className="shrink-0 rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100">Open</Link>
            </li>
          ))}</ul> : <EmptyState label="No active pick tasks" height={140} />}
        </Panel>
        <DashboardQueue title="Approvals" items={data.pendingApprovals} empty="No warehouse approvals are pending." />
        <div className="lg:col-span-2">
          <Panel eyebrow="Actions" title="Jump to">
            <DashboardActions items={[
              { label: "Receiving expected", to: "/staff/grns", icon: "PackagePlus" },
              { label: "Operator pick progress", to: "/staff/team", icon: "Users" },
              { label: "Transfers in transit", to: "/staff/stock-transfers", icon: "Truck" },
              { label: "Return inspection", to: "/staff/returns", icon: "RotateCcw" },
            ]} />
          </Panel>
        </div>
      </BottomGrid>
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

  const pickingTasks = work.filter((t) => t.taskType === "order-picking");
  const packingTasks = work.filter((t) => t.taskType === "order-packing");
  const doneTasks = work.filter((t) => t.status === "done" || t.status === "done");
  const kpis = {
    picking: { label: "Picking tasks", value: pickingTasks.length, to: undefined },
    packing: { label: "Packing tasks", value: packingTasks.length, to: undefined },
    done: { label: "Completed today", value: doneTasks.length, to: undefined },
    pending: { label: "Pending", value: pickingTasks.length + packingTasks.length - doneTasks.length, to: undefined },
  };

  return (
    <>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Object.entries(kpis).map(([key, val]) => {
          const toneName = key === "done" ? "emerald" : key === "pending" ? "rose" : key === "picking" ? "sky" : "indigo";
          const t = kpiTone(toneName);
          const Icon = resolveIcon(key === "picking" ? "Package" : key === "packing" ? "ShoppingBag" : key === "done" ? "CheckCircle" : "Clock");
          return (
            <div key={key} className={`relative h-full overflow-hidden rounded-2xl border bg-gradient-to-br ${t.card} p-4 shadow-[0_10px_26px_-22px_rgba(15,23,42,0.5)]`}>
              <div className="flex items-center gap-3">
                <span className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl shadow-sm ${t.iconTile}`}>
                  <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-[11px] font-semibold uppercase leading-tight tracking-[0.1em] text-slate-500">{val.label}</p>
                  <p className="mt-1 text-2xl font-black leading-none tracking-tight text-slate-900 sm:text-[1.65rem]">{fmtInt(val.value)}</p>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      <ChartRow
        areaData={[]}
        areaLabels={[]}
        areaColor="emerald"
        donutData={[
          { label: "Picking", value: pickingTasks.length },
          { label: "Packing", value: packingTasks.length },
          { label: "Done", value: doneTasks.length },
        ].filter((d) => d.value > 0)}
        donutLabel="My work"
        donutValue={fmtInt(work.length)}
      />

      <SideLayout
        listTitle="My pick list"
        listItems={pickingTasks.map((t) => ({ _id: t._id, label: t.relatedEntityNumber || t.title, value: t.status.replace(/-/g, " "), progress: t.status === "done" ? 100 : t.status === "in_progress" ? 50 : 0 }))}
        listEmptyLabel="No assigned picking work."
        alertCount={packingTasks.length}
        alertLabel="Packing queue"
        alertSub="Ready to pack"
        alertTone="emerald"
      />

      <BottomGrid>
        <div className="lg:col-span-2">
          <div className="grid gap-3 sm:grid-cols-2">
            {["order-picking", "order-packing"].map((taskType) => {
              const title = taskType === "order-picking" ? "My pick list" : "My pack list";
              const tasks = work.filter((task) => task.taskType === taskType);
              const Icon = resolveIcon(taskType === "order-picking" ? "Package" : "ShoppingBag");
              return (
                <section key={taskType} className="overflow-hidden rounded-3xl border border-slate-200/80 bg-white p-6 shadow-[0_12px_32px_-22px_rgba(15,23,42,0.35)] sm:p-8">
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
        </div>
      </BottomGrid>
    </>
  );
};

const DeliveryCoordinatorDashboard = ({ data }) => {
  const kpis = data?.kpis || {};
  const dispatch = safeObjects(data.workQueue);
  const outForDelivery = Number(kpis.outForDelivery?.value) || 0;
  const failed = Number(kpis.failedDeliveries?.value) || 0;
  const toDispatch = Number(kpis.shipmentsToDispatch?.value) || 0;

  return (
    <>

      <MetricCards roleKey="delivery-coordinator" data={data} keys={["shipmentsToDispatch", "outForDelivery", "failedDeliveries", "pendingCOD"]} />

      <ChartRow
        areaData={[]}
        areaLabels={[]}
        areaColor="orange"
        donutData={[
          { label: "To dispatch", value: toDispatch },
          { label: "Out for delivery", value: outForDelivery },
          { label: "Failed", value: failed },
        ].filter((d) => d.value > 0)}
        donutLabel="Shipments"
        donutValue={fmtInt(toDispatch + outForDelivery + failed)}
      />

      <SideLayout
        listTitle="Dispatch work"
        listItems={dispatch.map((item, i) => ({ _id: i, label: item.label, value: item.action, progress: 60 }))}
        listEmptyLabel="No shipment work is waiting"
        alertCount={failed}
        alertLabel="Failed deliveries"
        alertSub="Needs decision"
        alertTone="rose"
      />

      <BottomGrid>
        <Panel eyebrow="Remittances" title="Pending COD">
          <p className="text-3xl font-black text-slate-900">৳ {fmtInt(Number(kpis.pendingCOD?.value) || 0)}</p>
          <p className="mt-1 text-sm text-slate-500">Awaiting collection and reconciliation.</p>
          <div className="mt-4"><DashboardActions items={[{ label: "COD settlements", to: "/staff/cod-settlements" }, { label: "Shipments", to: "/staff/shipments" }]} /></div>
        </Panel>
        <div className="lg:col-span-2">
          <Panel eyebrow="Queue" title="Dispatch work" badge={dispatch.length}>
            {dispatch.length ? <ul className="divide-y divide-slate-100">{dispatch.slice(0, 12).map((item, i) => (
              <li key={i} className="py-2.5 text-sm"><p className="font-medium text-slate-900">{item.label}</p><p className="text-xs text-slate-500">{item.action}</p></li>
            ))}</ul> : <EmptyChart label="No shipment work is waiting" height={160} />}
          </Panel>
        </div>
      </BottomGrid>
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

      <MetricCards roleKey="accountant" data={data} keys={["collectedPayments", "paymentsToVerify", "pendingCOD", "openRefundRequests", "openExpenses"]} />

      <ChartRow
        areaData={series.slice(-12)}
        areaLabels={series.slice(-12).map((s) => s.label)}
        areaColor="indigo"
        donutData={[
          { label: "Collected", value: collected },
          { label: "Pending COD", value: pendingCOD },
          { label: "Refunds", value: refunds },
        ].filter((d) => d.value > 0)}
        donutLabel="Tracked cash"
        donutValue={cashTotal >= 1e3 ? `${(cashTotal / 1e3).toFixed(1)}k` : fmtInt(cashTotal)}
      />

      <SideLayout
        listTitle="Payments & settlements"
        listItems={safeObjects(data.pendingApprovals).map((item, i) => ({ _id: i, label: item.label || item.entity, value: item.action || item.status, progress: 50 }))}
        listEmptyLabel="No finance actions are pending."
        alertCount={pendingCOD + refunds}
        alertLabel="Cash in motion"
        alertSub="Awaiting reconciliation"
        alertTone="rose"
      />

      <BottomGrid>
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
        <div className="lg:col-span-2">
          <Panel eyebrow="Actions" title="Jump to"><DashboardActions items={data.quickActions} /></Panel>
        </div>
      </BottomGrid>
    </>
  );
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

      <MetricCards roleKey="customer-support-agent" data={data} keys={["openTickets", "unassignedTickets", "agingTickets", "waitingCustomerTickets", "openReturns", "warrantyClaims"]} />

      <ChartRow
        areaData={[]}
        areaLabels={[]}
        areaColor="emerald"
        donutData={ticketTypes.filter((t) => t.value > 0)}
        donutLabel="Open tickets"
        donutValue={fmtInt(Number(kpis.openTickets?.value) || 0)}
      />

      <SideLayout
        listTitle="Today's customer cases"
        listItems={queue.map((item, i) => ({ _id: i, label: item.label, value: item.action, progress: 50 }))}
        listEmptyLabel="No customer cases are waiting"
        alertCount={Number(kpis.agingTickets?.value) || 0}
        alertLabel="Aging tickets"
        alertSub="Needs attention"
        alertTone="rose"
      />

      <BottomGrid>
        <div className="lg:col-span-2">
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
        <Panel eyebrow="Actions" title="Open a work queue"><DashboardActions items={[
          { label: "Support tickets", to: "/staff/support-tickets", icon: "Mail" },
          { label: "Return requests", to: "/staff/returns", icon: "RotateCcw" },
          { label: "Warranty claims", to: "/staff/warranty-claims", icon: "Shield" },
          { label: "Orders & delivery status", to: "/staff/orders", icon: "ShoppingBag" },
          { label: "Customer records", to: "/staff/customers", icon: "Users" },
        ]} /></Panel>
      </BottomGrid>
    </>
  );
};

const ProcurementDashboard = ({ data, employee }) => {
  const analytics = useDashboardAnalytics({ employee });
  const series = normalizeSeries(analytics?.series);
  const pipeline = safeObjects(data.workQueue);

  return (
    <>

      <MetricCards roleKey="procurement-manager" data={data} keys={["requestsToConvert", "pendingPOs", "overduePurchaseOrders", "supplierDues", "pendingGRNs"]} />

      <ChartRow
        areaData={series.slice(-12)}
        areaLabels={series.slice(-12).map((s) => s.label)}
        areaColor="amber"
        donutData={[
          { label: "Requests to convert", value: Number(data.kpis?.requestsToConvert?.value) || 0 },
          { label: "Pending POs", value: Number(data.kpis?.pendingPOs?.value) || 0 },
          { label: "Overdue POs", value: Number(data.kpis?.overduePurchaseOrders?.value) || 0 },
        ].filter((d) => d.value > 0)}
        donutLabel="Purchase pipeline"
        donutValue={fmtInt((Number(data.kpis?.requestsToConvert?.value) || 0) + (Number(data.kpis?.pendingPOs?.value) || 0) + (Number(data.kpis?.overduePurchaseOrders?.value) || 0))}
      />

      <SideLayout
        listTitle="Requests & supplier actions"
        listItems={pipeline.map((item, i) => ({ _id: i, label: item.label, value: item.action, progress: 50 }))}
        listEmptyLabel="No procurement work is queued"
        alertCount={Number(data.kpis?.overduePurchaseOrders?.value) || 0}
        alertLabel="Overdue POs"
        alertSub="Need supplier follow-up"
        alertTone="rose"
      />

      <BottomGrid>
        <div className="lg:col-span-2">
          <Panel eyebrow="Actions" title="Jump to"><DashboardActions items={data.quickActions} /></Panel>
        </div>
      </BottomGrid>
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

      <MetricCards roleKey="product-manager" data={data} keys={["draftProducts", "pendingProductApprovals", "missingProductData", "lowStock", "pendingPOs"]} />

      <ChartRow
        areaData={series.slice(-12)}
        areaLabels={series.slice(-12).map((s) => s.label)}
        areaColor="sky"
        donutData={[
          { label: "Drafts", value: Number(data.kpis?.draftProducts?.value) || 0 },
          { label: "Pending approvals", value: Number(data.kpis?.pendingProductApprovals?.value) || 0 },
          { label: "Low stock", value: Number(data.kpis?.lowStock?.value) || 0 },
        ].filter((d) => d.value > 0)}
        donutLabel="Catalog state"
        donutValue={fmtInt((Number(data.kpis?.draftProducts?.value) || 0) + (Number(data.kpis?.pendingProductApprovals?.value) || 0))}
      />

      <SideLayout
        listTitle="Drafts & catalog review"
        listItems={pipeline.map((item, i) => ({ _id: i, label: item.label, value: item.action, progress: 50 }))}
        listEmptyLabel="No product review work is queued"
        alertCount={Number(data.kpis?.missingProductData?.value) || 0}
        alertLabel="Data gaps"
        alertSub="Missing product information"
        alertTone="rose"
      />

      <BottomGrid>
        <Panel eyebrow="Readiness" title="Catalog data completeness">
          {readiness ? (
            <div className="space-y-4">
              <Progress value={Number(readiness.pendingProductApprovals) || 0} target={Math.max(Number(readiness.pendingProductApprovals) || 1, 1)} label="Pending approvals" color="indigo" />
              <Progress value={Number(readiness.missingCost) || 0} target={Math.max(Number(readiness.missingCost) || 1, 1)} label="Missing cost" color="amber" />
              <Progress value={Number(readiness.missingImage) || 0} target={Math.max(Number(readiness.missingImage) || 1, 1)} label="Missing images" color="rose" />
            </div>
          ) : <EmptyChart label="Readiness data unavailable" height={180} />}
        </Panel>
        <div className="lg:col-span-2">
          <Panel eyebrow="Actions" title="Jump to"><DashboardActions items={data.quickActions} /></Panel>
        </div>
      </BottomGrid>
    </>
  );
};

const MarketingDashboard = ({ data, employee }) => {
  const analytics = useDashboardAnalytics({ employee });
  const series = normalizeSeries(analytics?.series);
  const pipeline = safeObjects(data.workQueue);

  return (
    <>

      <MetricCards roleKey="marketing-manager" data={data} keys={["activeCampaigns", "coupons", "couponUsage"]} />

      <ChartRow
        areaData={series.slice(-12)}
        areaLabels={series.slice(-12).map((s) => s.label)}
        areaColor="violet"
        donutData={[
          { label: "Active campaigns", value: Number(data.kpis?.activeCampaigns?.value) || 0 },
          { label: "Coupons", value: Number(data.kpis?.coupons?.value) || 0 },
        ].filter((d) => d.value > 0)}
        donutLabel="Campaigns"
        donutValue={fmtInt((Number(data.kpis?.activeCampaigns?.value) || 0) + (Number(data.kpis?.coupons?.value) || 0))}
      />

      <SideLayout
        listTitle="Campaigns & coupon activity"
        listItems={pipeline.map((item, i) => ({ _id: i, label: item.label, value: item.action, progress: 50 }))}
        listEmptyLabel="No campaign work is queued"
        alertCount={Number(data.kpis?.activeCampaigns?.value) || 0}
        alertLabel="Active campaigns"
        alertSub="Running now"
        alertTone="emerald"
      />

      <BottomGrid>
        <div className="lg:col-span-2">
          <Panel eyebrow="Actions" title="Jump to"><DashboardActions items={data.quickActions} /></Panel>
        </div>
      </BottomGrid>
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

      <MetricCards roleKey="sales-representative" data={data} keys={["myCustomers", "followUps", "overdueFollowUps"]} />

      <ChartRow
        areaData={targets.slice(-12).map((t) => ({ value: t.revenue, label: t.name }))}
        areaLabels={targets.slice(-12).map((t) => t.name)}
        areaColor="sky"
        donutData={[
          { label: "Customers", value: mine },
          { label: "Follow-ups", value: followUps },
          { label: "Overdue", value: overdue },
        ].filter((d) => d.value > 0)}
        donutLabel="My pipeline"
        donutValue={fmtInt(mine)}
      />

      <SideLayout
        listTitle="Follow-ups & assigned customers"
        listItems={pipeline.map((item, i) => ({ _id: i, label: item.label, value: item.action, progress: 50 }))}
        listEmptyLabel="No follow-ups are queued"
        alertCount={overdue}
        alertLabel="Overdue follow-ups"
        alertSub="Needs immediate action"
        alertTone="rose"
      />

      <BottomGrid>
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
        <div className="lg:col-span-2">
          <Panel eyebrow="Actions" title="Jump to"><DashboardActions items={data.quickActions} /></Panel>
        </div>
      </BottomGrid>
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

      <MetricCards roleKey="business" data={data} keys={["totalRevenue", "totalExpenses", "employees", "pendingApprovals", "pendingPurchases", "pendingRefunds"]} />

      <ChartRow
        areaData={series.slice(-12)}
        areaLabels={series.slice(-12).map((s) => s.label)}
        areaColor="emerald"
        donutData={[
          { label: "Revenue", value: revenue },
          { label: "Expenses", value: expenses },
          { label: "Net profit", value: Math.max(0, profit) },
        ].filter((d) => d.value > 0)}
        donutLabel="Net position"
        donutValue={profit >= 0 ? `৳${fmtInt(profit)}` : `৳${fmtInt(Math.abs(profit))}`}
      />

      <SideLayout
        listTitle="Approvals inbox"
        listItems={safeObjects(data.pendingApprovals).map((item, i) => ({ _id: i, label: item.label || item.entity, value: item.action || item.status, progress: 50 }))}
        listEmptyLabel="No approvals are waiting"
        alertCount={safeObjects(data.alerts).length}
        alertLabel="Business alerts"
        alertSub="Needs attention"
        alertTone="rose"
      />

      <BottomGrid>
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
        <div className="lg:col-span-2">
          <Panel eyebrow="Alerts" title="Business alerts" badge={safeObjects(data.alerts).length} tone="rose">
            {safeObjects(data.alerts).length ? <ul className="divide-y divide-slate-100">{safeObjects(data.alerts).slice(0, 10).map((item, i) => (
              <li key={i} className="py-2.5 text-sm"><p className="font-medium text-slate-900">{item.label}</p><p className="text-xs text-slate-500">{item.action || item.status}</p></li>
            ))}</ul> : <EmptyChart label="No active business alerts" height={140} />}
          </Panel>
        </div>
      </BottomGrid>
    </>
  );
};

const SuperAdminDashboard = ({ data, employee }) => {
  const analytics = useDashboardAnalytics({ employee });
  const series = normalizeSeries(analytics?.series);
  const setupActions = safeObjects(data.pendingApprovals);
  const systemAlerts = safeObjects(data.alerts);
  const quickActions = safeObjects(data.quickActions);
  const employees = Number(data.kpis?.employees?.value) || 0;
  const suspended = Number(data.kpis?.suspended?.value) || 0;

  return (
    <>

      <MetricCards roleKey="admin" data={data} keys={["branches", "warehouses", "employees", "suspended"]} />

      <ChartRow
        areaData={series.slice(-12)}
        areaLabels={series.slice(-12).map((s) => s.label)}
        areaColor="emerald"
        donutData={[
          { label: "Active employees", value: Math.max(0, employees - suspended) },
          { label: "Suspended accounts", value: suspended },
        ].filter((d) => d.value > 0)}
        donutLabel="Workforce health"
        donutValue={fmtInt(employees)}
      />

      <SideLayout
        listTitle="Setup actions"
        listItems={setupActions.map((item, i) => ({ _id: i, label: item.label || item.entity, value: item.action || item.status, progress: 50 }))}
        listEmptyLabel="No setup actions are pending"
        alertCount={systemAlerts.length}
        alertLabel="System alerts"
        alertSub="Needs review"
        alertTone="rose"
      />

      <BottomGrid>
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
        <div className="lg:col-span-2">
          {quickActions.length > 0 && (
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
          )}
        </div>
      </BottomGrid>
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
        <RoleHeader roleLabel={roleTitle} onRefresh={onRefresh} />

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

  // Silent background refresh when a relevant SSE event arrives (no flicker, keeps scroll/input)
  useEffect(() => {
    const onNotifUpdate = (ev) => {
      try {
        const detail = ev.detail || {};
        const { type, relatedModel } = detail;
        if (!type) return;
        loadDashboard();
      } catch { /* ignore */ }
    };
    window.addEventListener("notif:update", onNotifUpdate);
    return () => window.removeEventListener("notif:update", onNotifUpdate);
  }, [loadDashboard]);

  return <StaffDashboardContent employee={employee} data={data} loading={loading} error={error} onRefresh={loadDashboard} />;
}
