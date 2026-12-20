import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import {
  LayoutDashboard, ShoppingBag, Package, Truck, CreditCard, RotateCcw, Scan,
  Banknote, Mail, Users, Shield, Users as UsersIcon, BarChart3, TrendingUp,
  AlertTriangle, RefreshCw, Clock, List, CheckCircle, LogOut,
  Boxes, ContactRound, Store, Network, ShoppingCart, Building2, Megaphone,
} from "lucide-react";
import API from "../../services/api";
import { useWorkspace } from "../../context/WorkspaceContext";

const fmtInt = (n) => Number(n || 0).toLocaleString();
const safeObjects = (value) => Array.isArray(value)
  ? value.filter((item) => item && typeof item === "object" && !Array.isArray(item))
  : [];

const ICONS = {
  LayoutDashboard, ShoppingBag, Package, Truck, CreditCard, RotateCcw, Scan,
  Banknote, Mail, Users, Shield, UsersIcon, BarChart3, TrendingUp,
  AlertTriangle, RefreshCw, Clock, List, CheckCircle, LogOut,
  Boxes, ContactRound, Store, Network, ShoppingCart, Building2, Megaphone,
};
const resolveIcon = (name) => ICONS[name] || Package;

const colorByKey = (key) => {
  const map = {
    orders: { bg: "bg-blue-50", text: "text-blue-600" },
    pendingOrders: { bg: "bg-blue-50", text: "text-blue-600" },
    revenue: { bg: "bg-emerald-50", text: "text-emerald-600" },
    netSales: { bg: "bg-emerald-50", text: "text-emerald-600" },
    grossProfit: { bg: "bg-indigo-50", text: "text-indigo-600" },
    collectedPayments: { bg: "bg-blue-50", text: "text-blue-600" },
    pendingCOD: { bg: "bg-orange-50", text: "text-orange-600" },
    pendingRefunds: { bg: "bg-rose-50", text: "text-rose-600" },
    pendingPOs: { bg: "bg-amber-50", text: "text-amber-600" },
    lowStock: { bg: "bg-amber-50", text: "text-amber-600" },
    outOfStock: { bg: "bg-rose-50", text: "text-rose-600" },
    stockValue: { bg: "bg-indigo-50", text: "text-indigo-600" },
    openTickets: { bg: "bg-blue-50", text: "text-blue-600" },
    openReturns: { bg: "bg-rose-50", text: "text-rose-600" },
    todayOrders: { bg: "bg-blue-50", text: "text-blue-600" },
    todayRevenue: { bg: "bg-emerald-50", text: "text-emerald-600" },
    todaySales: { bg: "bg-emerald-50", text: "text-emerald-600" },
    pendingGRNs: { bg: "bg-amber-50", text: "text-amber-600" },
    branches: { bg: "bg-slate-50", text: "text-slate-600" },
    warehouses: { bg: "bg-slate-50", text: "text-slate-600" },
    suspended: { bg: "bg-rose-50", text: "text-rose-600" },
    employees: { bg: "bg-slate-50", text: "text-slate-600" },
    coupons: { bg: "bg-slate-50", text: "text-slate-600" },
    openExpenses: { bg: "bg-slate-50", text: "text-slate-600" },
  };
  return map[key] || { bg: "bg-slate-100", text: "text-slate-600" };
};

const StatCard = ({ label, value, to, statKey }) => {
  const color = colorByKey(statKey);
  const Icon = resolveIcon(statKey === "pendingCOD" || statKey === "pendingRefunds" ? (statKey === "pendingCOD" ? "Banknote" : "RotateCcw") : label.toLowerCase().includes("profit") ? "TrendingUp" : label.toLowerCase().includes("stock") ? "Package" : "ShoppingBag");
  return (
    <Link
      to={to || "#"}
      className="group block rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-sm hover:border-emerald-300 hover:shadow-md transition"
      onClick={(e) => { if (!to) e.preventDefault(); }}
    >
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">{label}</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{value}</p>
        </div>
        <div className={`p-3 rounded-xl ${color.bg} ${color.text}`}>
          <Icon className="h-6 w-6" />
        </div>
      </div>
      {to && (
        <div className="mt-4 flex items-center justify-end text-xs font-semibold text-emerald-600 group-hover:opacity-90 transition">
          View details
        </div>
      )}
    </Link>
  );
};

const ActionItem = ({ label, to, icon: IconName }) => {
  const Icon = resolveIcon(IconName);
  return (
    <Link to={to || "#"} className="flex items-center gap-2 px-3 py-2 rounded-lg text-sm text-slate-600 hover:bg-slate-50 hover:text-slate-900 transition border border-transparent hover:border-emerald-200" onClick={(e) => { if (!to) e.preventDefault(); }}>
      <Icon className="w-4 h-4" />
      {label}
    </Link>
  );
};

const sectionCard = (header, body) => (
  <div className="rounded-xl border border-slate-200 bg-white shadow-sm mb-6 overflow-hidden">
    <div className="border-b border-slate-100 px-4 py-3 bg-slate-50">{header}</div>
    <div className="p-4">{body}</div>
  </div>
);

const MetricCards = ({ data, keys }) => {
  const kpis = data?.kpis && typeof data.kpis === "object" ? data.kpis : {};
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {keys.filter((key) => kpis[key]).map((key) => (
        <StatCard key={key} statKey={key} label={kpis[key].label} value={key === "grossProfit" && kpis[key].value == null ? "Cost missing" : fmtInt(kpis[key].value)} to={kpis[key].to} />
      ))}
    </div>
  );
};

const DashboardActions = ({ items = [] }) => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
    {items.map((item, index) => <ActionItem key={`${item.label}-${index}`} label={item.label} to={item.to} icon={item.icon || "LayoutDashboard"} />)}
  </div>
);

const MODULE_PRESENTATION = [
  { match: ["company", "branch"], title: "Organization", description: "Companies, branches and organizational setup", icon: "Building2", color: "from-sky-500 to-blue-700" },
  { match: ["inventory", "serialized", "barcode", "stock", "grn"], title: "Inventory & Warehouse", description: "Stock, receiving, serials and transfers", icon: "Boxes", color: "from-emerald-500 to-teal-700" },
  { match: ["purchase", "supplier"], title: "Procurement", description: "Purchase requests, orders and suppliers", icon: "ShoppingCart", color: "from-amber-500 to-orange-700" },
  { match: ["pos", "order", "commercial"], title: "Sales & POS", description: "Orders, point of sale and commercial documents", icon: "Store", color: "from-violet-500 to-indigo-700" },
  { match: ["finance", "refund", "cod", "payment", "expense", "journal", "account", "reconcil"], title: "Accounting & Finance", description: "Payments, expenses, refunds and accounting", icon: "CreditCard", color: "from-cyan-500 to-blue-700" },
  { match: ["employee", "team", "attendance", "payroll", "work"], title: "People & Operations", description: "Employees, teams, attendance and payroll", icon: "ContactRound", color: "from-rose-500 to-pink-700" },
  { match: ["customer", "support", "return", "warranty"], title: "Customer Management", description: "Customers, support cases and returns", icon: "Users", color: "from-fuchsia-500 to-purple-700" },
  { match: ["shipment", "dispatch", "courier", "delivery"], title: "Delivery & Logistics", description: "Dispatch, shipment and delivery follow-up", icon: "Truck", color: "from-orange-500 to-red-700" },
  { match: ["marketing", "coupon"], title: "Marketing", description: "Campaigns and coupon management", icon: "Megaphone", color: "from-pink-500 to-rose-700" },
  { match: ["report", "dashboard"], title: "Reporting & Analytics", description: "Role-scoped reports and operational insights", icon: "BarChart3", color: "from-indigo-500 to-violet-700" },
];

const moduleForMenuItem = (item) => {
  const route = String(item?.route || "");
  if (!route.startsWith("/staff/") || route === "/staff/dashboard") return null;
  const tokens = `${route} ${item.label || ""}`.toLowerCase();
  const presentation = MODULE_PRESENTATION.find((module) => module.match.some((term) => tokens.includes(term)));
  return presentation ? { ...presentation, route, label: item.label } : null;
};

const ErpNetwork = ({ menu = [] }) => {
  const [activeRoute, setActiveRoute] = useState(null);
  const modules = [...new Map(menu.map(moduleForMenuItem).filter(Boolean).map((module) => [module.title, module])).values()];
  const selectedModule = modules.find((module) => module.route === activeRoute);
  if (!modules.length) return null;

  return (
    <section aria-labelledby="erp-network-title" className="mb-7 overflow-hidden rounded-3xl border-slate-700 bg-gradient-to-br from-slate-950 via-slate-900 to-indigo-950 p-5 text-white shadow-xl sm:p-7">
      <div className="mb-5 flex-col items-start justify-between gap-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full border-emerald-300/50 bg-gradient-to-br from-emerald-400 to-cyan-600 shadow-lg shadow-emerald-950/50 ring-4 ring-white/10"><Network className="h-7 w-7" aria-hidden="true" /></span>
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-300">Connected workspace · central hub</p>
            <h2 id="erp-network-title" className="mt-1 text-xl font-bold sm:text-2xl">ECOMERP ecosystem</h2>
            <p className="mt-1 text-sm text-slate-300">Open a module available in your authorized workspace.</p>
          </div>
        </div>
        <span className="rounded-full border-white/15 bg-white/5 px-3 py-1 text-xs text-slate-300">{modules.length} authorized areas</span>
      </div>
      <div className="relative grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="pointer-events-none absolute left-1/2 top-1/2 hidden h-px w-4/5 -translate-x-1/2 bg-gradient-to-r from-transparent via-emerald-400/50 to-transparent lg:block" aria-hidden="true" />
        {modules.map((module) => {
          const Icon = resolveIcon(module.icon);
          const active = activeRoute === module.route;
          return (
            <Link
              key={module.route}
              to={module.route}
              onFocus={() => setActiveRoute(module.route)}
              onMouseEnter={() => setActiveRoute(module.route)}
              onMouseLeave={() => setActiveRoute(null)}
              onBlur={() => setActiveRoute(null)}
              aria-label={`Open ${module.label}`}
              className={`group relative z-10 flex min-h-32 flex-col items-center justify-center rounded-2xl border p-3 text-center transition duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-300 ${active ? "scale-[1.03] border-emerald-300 bg-white/15 shadow-lg shadow-emerald-900/30" : "border-white/10 bg-white/[0.06] hover:-translate-y-1 hover:border-white/30 hover:bg-white/10"}`}
            >
              <span className={`mb-2 grid h-11 w-11 place-items-center rounded-full bg-gradient-to-br ${module.color} shadow-lg ring-4 ring-white/10`}><Icon className="h-5 w-5" aria-hidden="true" /></span>
              <span className="text-xs font-semibold leading-tight sm:text-sm">{module.title}</span>
              <span className="mt-1 line-clamp-2 text-[10px] leading-snug text-slate-300">{module.description}</span>
            </Link>
          );
        })}
      </div>
      {selectedModule && <p className="sr-only" role="status">{selectedModule.title}: {selectedModule.description}</p>}
    </section>
  );
};

const DashboardQueue = ({ title, items, empty }) => sectionCard(
  <span className="text-sm font-bold uppercase tracking-wider text-slate-900">{title}</span>,
  safeObjects(items).length
    ? <ul className="divide-y divide-slate-100">{safeObjects(items).map((item, index) => (
        <li key={`${item.label}-${index}`} className="flex items-center justify-between gap-3 py-3 text-sm">
          <div><p className="font-medium text-slate-900">{item.label || item.entity}</p><p className="text-xs text-slate-500">{item.action || item.status || ""}</p></div>
          {item.to && <Link to={item.to} className="text-xs font-semibold text-emerald-700 hover:underline">Open</Link>}
        </li>
      ))}</ul>
    : <p className="py-4 text-center text-sm text-slate-500">{empty}</p>
);

const OperationsManagerDashboard = ({ data, onRefresh }) => {
  const tower = data.controlTower || {};
  const [selectedWarehouse, setSelectedWarehouse] = useState("");
  const [selectedOrderIds, setSelectedOrderIds] = useState([]);
  const [reasonByShipment, setReasonByShipment] = useState({});
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  const warehouseById = new Map((tower.warehouses || []).map((w) => [String(w._id), w]));

  const assignOrders = async (orderIds) => {
    if (!selectedWarehouse || !orderIds.length) return;
    setBusy(true);
    setActionError("");
    setActionMessage("");
    try {
      const path = orderIds.length === 1 ? "/staff/operations/orders/assign" : "/staff/operations/orders/bulk-assign";
      const body = orderIds.length === 1
        ? { orderId: orderIds[0], warehouseId: selectedWarehouse }
        : { orderIds, warehouseId: selectedWarehouse };
      await API.post(path, body);
      setSelectedOrderIds([]);
      const manager = warehouseById.get(selectedWarehouse);
      setActionMessage(`Routed ${orderIds.length} order${orderIds.length === 1 ? "" : "s"} to ${manager?.name || "the selected warehouse"}'s warehouse manager.`);
      await onRefresh();
    } catch (error) {
      setActionError(error.response?.data?.message || "Unable to route the selected orders.");
    } finally {
      setBusy(false);
    }
  };

  const decideDelivery = async (shipmentId, decision) => {
    const reason = String(reasonByShipment[shipmentId] || "").trim();
    if (!reason) {
      setActionError("Enter a reason before choosing a failed-delivery action.");
      return;
    }
    setBusy(true);
    setActionError("");
    setActionMessage("");
    try {
      await API.post(`/staff/operations/shipments/${shipmentId}/failed-delivery-decision`, { decision, reason });
      setActionMessage(`Failed delivery recorded: ${decision.replace(/-/g, " ")}.`);
      await onRefresh();
    } catch (error) {
      setActionError(error.response?.data?.message || "Unable to update this failed delivery.");
    } finally {
      setBusy(false);
    }
  };

  const toggleOrder = (orderId) => setSelectedOrderIds((current) => (
    current.includes(orderId) ? current.filter((id) => id !== orderId) : [...current, orderId]
  ));
  const fmtDate = (value) => value ? new Date(value).toLocaleString() : "—";

  return (
    <>
      <h2 className="mb-4 text-lg font-bold text-slate-900">Operations control tower</h2>
      <MetricCards data={data} keys={["pendingOrders", "unassignedOrders", "delayedOrders", "failedDeliveries", "shipmentsToDispatch", "escalatedItems", "pendingOperationalReviews", "warehouseWorkload", "deliveryCoordinatorWorkload"]} />
      {actionError && <p role="alert" className="my-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{actionError}</p>}
      {actionMessage && <p role="status" className="my-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{actionMessage}</p>}

      <section className="my-6 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="font-semibold text-slate-900">Route unassigned orders to a warehouse</h3><p className="text-xs text-slate-500">Select a warehouse. The order is routed to that warehouse's warehouse manager, who delegates picking, packing, and preparation to warehouse operators.</p></div>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Assignment warehouse" value={selectedWarehouse} onChange={(event) => setSelectedWarehouse(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Select warehouse</option>
              {(tower.warehouses || []).map((warehouse) => {
                const manager = warehouse.manager;
                return (
                  <option key={warehouse._id} value={warehouse._id}>
                    {warehouse.name} {manager ? `· ${manager.name}` : ""}
                  </option>
                );
              })}
            </select>
            <button type="button" disabled={busy || !selectedOrderIds.length || !selectedWarehouse} onClick={() => assignOrders(selectedOrderIds)} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Route selected ({selectedOrderIds.length})</button>
          </div>
        </div>
        {safeObjects(tower.unassignedOrders).length ? (
          <ul className="divide-y divide-slate-100">{tower.unassignedOrders.map((order) => (
            <li key={order._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <label className="flex items-center gap-3">
                <input type="checkbox" checked={selectedOrderIds.includes(order._id)} onChange={() => toggleOrder(order._id)} />
                <span><span className="block font-medium text-slate-900">{order.orderNumber}</span><span className="text-xs text-slate-500">{order.orderStatus} · {fmtDate(order.createdAt)}</span></span>
              </label>
              <button type="button" disabled={busy || !selectedWarehouse} onClick={() => assignOrders([order._id])} className="rounded-lg border border-emerald-300 px-3 py-1.5 text-xs font-semibold text-emerald-700 disabled:opacity-50">Route to warehouse</button>
            </li>
          ))}</ul>
        ) : <p className="py-4 text-center text-sm text-slate-500">No unassigned orders in your company scope.</p>}
      </section>

      <div className="my-6 grid gap-6 lg:grid-cols-2">
        {sectionCard(<span className="text-sm font-bold uppercase tracking-wider text-slate-900">Delayed orders (past stage SLA)</span>,
          safeObjects(tower.delayedOrders).length
            ? <ul className="divide-y divide-slate-100">{tower.delayedOrders.map((order) => <li key={order._id} className="py-3"><p className="font-medium text-slate-900">{order.orderNumber}</p><p className="text-xs text-slate-500">{order.orderStatus} · {order.reason}</p></li>)}</ul>
            : <p className="py-4 text-center text-sm text-slate-500">No delayed orders.</p>)}
        {sectionCard(<span className="text-sm font-bold uppercase tracking-wider text-slate-900">Warehouse workload</span>,
          safeObjects(tower.warehouseWorkload).length
            ? <ul className="divide-y divide-slate-100">{tower.warehouseWorkload.map((member) => <li key={member._id} className="flex justify-between py-3 text-sm"><span>{member.name} · Warehouse operator</span><strong>{member.openTasks} open</strong></li>)}</ul>
            : <p className="py-4 text-center text-sm text-slate-500">No warehouse operators in scope.</p>)}
        {sectionCard(<span className="text-sm font-bold uppercase tracking-wider text-slate-900">Delivery coordinator workload</span>,
          safeObjects(tower.deliveryCoordinatorWorkload).length
            ? <ul className="divide-y divide-slate-100">{tower.deliveryCoordinatorWorkload.map((member) => <li key={member._id} className="flex justify-between py-3 text-sm"><span>{member.name} · Delivery coordinator</span><strong>{member.openTasks} open</strong></li>)}</ul>
            : <p className="py-4 text-center text-sm text-slate-500">No delivery coordinators in scope.</p>)}
      </div>

      <section className="my-6 rounded-2xl border border-slate-200 bg-white p-5">
        <h3 className="mb-3 font-semibold text-slate-900">Failed deliveries — decide and record a reason</h3>
        {safeObjects(tower.failedDeliveries).length ? <ul className="divide-y divide-slate-100">{tower.failedDeliveries.map((shipment) => (
          <li key={shipment._id} className="py-4">
            <p className="font-medium text-slate-900">{shipment.shipmentNumber} · {shipment.order?.orderNumber || "Order"}</p>
            <p className="mb-2 text-xs text-slate-500">{shipment.failureReason || "No failure reason recorded"} · {shipment.warehouse?.name || "Warehouse"} · {fmtDate(shipment.failedAt)}</p>
            <input aria-label={`Reason for ${shipment.shipmentNumber}`} value={reasonByShipment[shipment._id] || ""} onChange={(event) => setReasonByShipment((current) => ({ ...current, [shipment._id]: event.target.value }))} placeholder="Required decision reason" className="mb-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm" />
            <div className="flex flex-wrap gap-2">{[["retry", "Re-attempt"], ["return-to-origin", "Return to origin"], ["cancel", "Cancel"]].map(([decision, label]) => (
              <button key={decision} type="button" disabled={busy} onClick={() => decideDelivery(shipment._id, decision)} className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50">{label}</button>
            ))}</div>
          </li>
        ))}</ul> : <p className="py-4 text-center text-sm text-slate-500">No failed deliveries need a decision.</p>}
      </section>

      <section className="my-6 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold text-slate-900">Shipments to dispatch</h3>
            <p className="mt-1 text-sm text-slate-500">{safeObjects(tower.shipmentsToDispatch).length} shipment(s) need a Delivery Coordinator.</p>
          </div>
          <Link to="/staff/dispatch-assignments" className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
            Open dispatch assignments
          </Link>
        </div>
      </section>

      <div className="my-6 grid gap-6 lg:grid-cols-2">
        {sectionCard(<span className="text-sm font-bold uppercase tracking-wider text-slate-900">Escalated work</span>,
          safeObjects(tower.escalatedItems).length
            ? <ul className="divide-y divide-slate-100">{tower.escalatedItems.map((item) => <li key={item._id} className="py-3"><p className="font-medium text-slate-900">{item.title}</p><p className="text-xs text-slate-500">{item.taskNumber} · {item.assignedTo?.name || "Unassigned"}</p></li>)}</ul>
            : <p className="py-4 text-center text-sm text-slate-500">No escalated tasks.</p>)}
        {sectionCard(<span className="text-sm font-bold uppercase tracking-wider text-slate-900">Pending operational reviews</span>,
          safeObjects([]).length
            ? <ul className="divide-y divide-slate-100"></ul>
            : <p className="py-4 text-center text-sm text-slate-500">No submitted work awaiting your review.</p>)}
        {sectionCard(<span className="text-sm font-bold uppercase tracking-wider text-slate-900">Today&apos;s dispatch plan</span>,
          safeObjects(tower.dispatchPlan).length
            ? <ul className="divide-y divide-slate-100">{tower.dispatchPlan.map((shipment) => <li key={shipment._id} className="py-3"><p className="font-medium text-slate-900">{shipment.shipmentNumber} · {shipment.order?.orderNumber || "Order"}</p><p className="text-xs text-slate-500">{shipment.status} · {shipment.warehouse?.name || "Warehouse"} · {fmtDate(shipment.createdAt)}</p></li>)}</ul>
            : <p className="py-4 text-center text-sm text-slate-500">No shipments are on today&apos;s dispatch plan.</p>)}
      </div>
    </>
  );
};

const BranchManagerDashboard = ({ data }) => {
  const teamRoster = safeObjects(data.roleData?.teamRoster);
  return (
    <>
      <h2 className="mb-4 text-lg font-bold text-slate-900">Branch team today</h2>
      <MetricCards data={data} keys={["teamToday", "teamAttendance", "stuckWork", "overdueExecution", "todayRevenue", "todayOrders", "branchSales", "branchProfitLoss", "pendingReviews", "escalatedWork", "expensesToApprove", "purchaseRequestsToApprove"]} />
      <div className="my-6 grid gap-6 lg:grid-cols-2">
        {DashboardQueue({ title: "Expenses and approvals", items: data.pendingApprovals, empty: "No branch approvals are pending." })}
        {DashboardQueue({ title: "Stuck work", items: data.alerts, empty: "No branch alerts." })}
      </div>
      {sectionCard(<span className="text-sm font-bold uppercase tracking-wider text-slate-900">Team attendance and workload</span>,
        teamRoster.length
          ? <ul className="divide-y divide-slate-100">{teamRoster.map((member) => <li key={member._id} className="flex items-center justify-between gap-3 py-3 text-sm"><span>{member.name} · {member.role}</span><span className="text-right text-xs text-slate-500">{member.attendance?.checkedIn ? "Checked in" : "Not checked in"} · {member.openTasks || 0} open tasks · {member.overdueTasks || 0} overdue</span></li>)}</ul>
          : <p className="py-4 text-center text-sm text-slate-500">Team attendance is unavailable until a branch team is assigned.</p>)}
      <DashboardActions items={[
        { label: "Open team workload", to: "/staff/team", icon: "Users" },
        { label: "Review expenses", to: "/staff/expenses", icon: "Banknote" },
        { label: "Branch sales", to: "/staff/orders", icon: "TrendingUp" },
      ]} />
    </>
  );
};

const WarehouseManagerDashboard = ({ data, onRefresh }) => {
  const fulfillmentTasks = safeObjects(data.roleData?.fulfillmentTasks);
  const operators = safeObjects(data.roleData?.warehouseOperators);
  const [selectedTaskIds, setSelectedTaskIds] = useState([]);
  const [operatorId, setOperatorId] = useState("");
  const [taskType, setTaskType] = useState("order-picking");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const toggleTask = (taskId) => setSelectedTaskIds((current) =>
    current.includes(taskId) ? current.filter((id) => id !== taskId) : [...current, taskId]
  );

  const bulkDelegate = async () => {
    if (!selectedTaskIds.length || !operatorId) return;
    setBusy(true);
    setMessage("");
    setError("");
    try {
      const response = await API.post("/staff/operations/warehouse/bulk-delegate", {
        parentTaskIds: selectedTaskIds,
        operatorId,
        taskType,
        priority: "high",
      });
      const payload = response.data?.data || response.data;
      setMessage(`${payload?.total || selectedTaskIds.length} fulfillment task(s) assigned.`);
      setSelectedTaskIds([]);
      await onRefresh();
    } catch (requestError) {
      setError(requestError.response?.data?.message || requestError.message || "Unable to assign the selected tasks.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <h2 className="mb-4 text-lg font-bold text-slate-900">Warehouse floor and receiving</h2>
      <MetricCards data={data} keys={["expectedReceiving", "pendingGRNs", "lowStock", "outOfStock", "pendingTransfers", "returnInspection", "stockValue"]} />
      <section className="my-6 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-semibold text-slate-900">Bulk fulfillment assignment</h3>
            <p className="mt-1 text-xs text-slate-500">Select multiple orders, one operator, and the work stage. No per-order opening is required.</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <select value={taskType} onChange={(event) => setTaskType(event.target.value)} aria-label="Fulfillment stage" className="h-10 rounded-lg border border-slate-300 px-3 text-sm">
              <option value="order-picking">Picking</option>
              <option value="order-packing">Packing</option>
            </select>
            <select value={operatorId} onChange={(event) => setOperatorId(event.target.value)} aria-label="Warehouse operator" className="h-10 min-w-56 rounded-lg border border-slate-300 px-3 text-sm">
              <option value="">Select warehouse operator</option>
              {operators.map((operator) => (
                <option key={operator._id} value={operator._id}>{operator.name}{operator.employeeId ? ` · ${operator.employeeId}` : ""}</option>
              ))}
            </select>
            <button type="button" onClick={bulkDelegate} disabled={busy || !selectedTaskIds.length || !operatorId} className="h-10 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50">
              {busy ? "Assigning..." : `Assign selected (${selectedTaskIds.length})`}
            </button>
          </div>
        </div>
        {error && <p role="alert" className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}
        {message && <p role="status" className="mb-3 rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{message}</p>}
        {fulfillmentTasks.length ? (
          <div>
            <button type="button" onClick={() => setSelectedTaskIds(selectedTaskIds.length === fulfillmentTasks.length ? [] : fulfillmentTasks.map((task) => task._id))} className="mb-2 text-xs font-semibold text-emerald-700">
              {selectedTaskIds.length === fulfillmentTasks.length ? "Clear selection" : "Select all"}
            </button>
            <ul className="divide-y divide-slate-100">{fulfillmentTasks.map((task) => (
              <li key={task._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <label className="flex items-center gap-3">
                  <input type="checkbox" checked={selectedTaskIds.includes(task._id)} onChange={() => toggleTask(task._id)} />
                  <span><span className="block font-medium text-slate-900">{task.relatedEntityNumber ? `Order ${task.relatedEntityNumber}` : task.title}</span><span className="text-xs text-slate-500">{task.status.replace(/-/g, " ")}</span></span>
                </label>
                <Link to={`/staff/tasks/${task._id}`} className="text-xs font-semibold text-emerald-700 hover:underline">Open task</Link>
              </li>
            ))}</ul>
          </div>
        ) : <p className="py-4 text-center text-sm text-slate-500">No orders are waiting for warehouse fulfillment.</p>}
      </section>
      <div className="my-6 grid gap-6 lg:grid-cols-2">
        {DashboardQueue({ title: "Operator pick progress", items: (data.roleData?.pickProgress || []).map((task) => ({ label: task.title, action: `${task.assignedTo?.name || "Unassigned"} · ${task.status}`, to: "/staff/team" })), empty: "No active pick tasks." })}
        {DashboardQueue({ title: "Approvals", items: data.pendingApprovals, empty: "No warehouse approvals are pending." })}
      </div>
      <DashboardActions items={[
        { label: "Receiving expected", to: "/staff/grns", icon: "Package" },
        { label: "Operator pick progress", to: "/staff/team", icon: "Users" },
        { label: "Transfers in transit", to: "/staff/stock-transfers", icon: "Truck" },
        { label: "Return inspection", to: "/staff/returns", icon: "RotateCcw" },
      ]} />
    </>
  );
};

const WarehouseOperatorDashboard = ({ data, onRefresh }) => {
  const [busyTask, setBusyTask] = useState("");
  const [error, setError] = useState("");
  const work = safeObjects(data.roleData?.myWork);
  const updateTask = async (task, status) => {
    setBusyTask(task._id);
    setError("");
    try {
      await API.patch(`/tasks/${task._id}/status`, { status });
      await onRefresh();
    } catch (requestError) {
      setError(requestError.response?.data?.message || "Unable to update this work item.");
    } finally {
      setBusyTask("");
    }
  };
  return (
    <div className="grid min-h-[65vh] gap-6 md:grid-cols-2">
      {["order-picking", "order-packing"].map((taskType) => {
        const title = taskType === "order-picking" ? "My pick list" : "My pack list";
        const tasks = work.filter((task) => task.taskType === taskType);
        const Icon = resolveIcon(taskType === "order-picking" ? "Package" : "ShoppingBag");
        return <section key={taskType} className="rounded-3xl border-2 border-slate-200 bg-white p-8 shadow-sm">
          <Icon className="mb-6 h-14 w-14 text-emerald-600" />
          <h2 className="text-3xl font-bold text-slate-900">{title}</h2>
          {error && <p role="alert" className="mt-3 text-sm text-rose-700">{error}</p>}
          {tasks.length ? <ul className="mt-5 space-y-3">{tasks.map((task) => (
            <li key={task._id} className="rounded-xl border border-slate-200 p-4">
              <p className="font-semibold text-slate-900">{task.relatedEntityNumber || task.title}</p>
              <p className="mt-1 text-xs text-slate-500">{task.status} {task.dueDate ? `· Due ${new Date(task.dueDate).toLocaleString()}` : ""}</p>
              <div className="mt-3 flex gap-2">
                {task.status !== "in_progress" && task.status !== "in-progress" && <button type="button" disabled={busyTask === task._id} onClick={() => updateTask(task, "in_progress")} className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Start</button>}
                {(task.status === "in_progress" || task.status === "in-progress") && <button type="button" disabled={busyTask === task._id} onClick={() => updateTask(task, "done")} className="rounded-lg bg-blue-700 px-4 py-2 text-sm font-bold text-white disabled:opacity-50">Done</button>}
              </div>
            </li>
          ))}</ul> : <p className="mt-4 text-slate-500">No assigned {taskType === "order-picking" ? "picking" : "packing"} work.</p>}
        </section>;
      })}
    </div>
  );
};

const DeliveryCoordinatorDashboard = ({ data }) => (
  <>
    <h2 className="mb-4 text-lg font-bold text-slate-900">Delivery dispatch</h2>
    <MetricCards data={data} keys={["shipmentsToDispatch", "outForDelivery", "failedDeliveries", "pendingCOD"]} />
    <div className="my-6 rounded-2xl border border-slate-200 bg-white p-5">
      <h3 className="mb-3 font-semibold text-slate-900">Dispatch actions</h3>
      <DashboardActions items={[
        { label: "To dispatch", to: "/staff/shipments", icon: "Truck" },
        { label: "Out for delivery", to: "/staff/shipments", icon: "Package" },
        { label: "Failed attempts", to: "/staff/shipments", icon: "AlertTriangle" },
        { label: "COD to collect", to: "/staff/cod-settlements", icon: "Banknote" },
      ]} />
    </div>
    {DashboardQueue({ title: "Courier work queue", items: data.workQueue, empty: "No shipment work is waiting." })}
  </>
);

const AccountantDashboard = ({ data }) => (
  <>
    <h2 className="mb-4 text-lg font-bold text-slate-900">Finance operations</h2>
    <MetricCards data={data} keys={["collectedPayments", "paymentsToVerify", "pendingCOD", "openRefundRequests", "openExpenses"]} />
    <div className="my-6"><DashboardQueue title="Payments, settlements, refunds, and expenses" items={data.pendingApprovals} empty="No finance actions are pending." /></div>
    <DashboardActions items={data.quickActions} />
  </>
);

const CustomerSupportDashboard = ({ data }) => (
  <>
    <div className="mb-5">
      <h2 className="text-xl font-bold text-slate-900">Customer Support Desk</h2>
      <p className="mt-1 text-sm text-slate-600">Customer questions, order issues, returns, and warranty cases—start with the most urgent queue.</p>
    </div>
    <MetricCards data={data} keys={["openTickets", "unassignedTickets", "agingTickets", "waitingCustomerTickets", "openReturns", "warrantyClaims"]} />
    <div className="my-6 grid gap-6 xl:grid-cols-[1.4fr_1fr]">
      <DashboardQueue
        title="Today's customer case queue"
        items={data.workQueue}
        empty="No customer cases are waiting."
      />
      <section className="mb-6 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="border-b border-slate-100 bg-slate-50 px-4 py-3">
          <h3 className="text-sm font-bold uppercase tracking-wider text-slate-900">Your work, in order</h3>
        </div>
        <ol className="space-y-4 p-4 text-sm">
          <li><span className="font-semibold text-slate-900">1. Reply to customer</span><p className="mt-1 text-slate-600">Check new, unassigned, or overdue tickets first; record the response and next step.</p></li>
          <li><span className="font-semibold text-slate-900">2. Help with the order</span><p className="mt-1 text-slate-600">Look up order and delivery status. Send delivery problems to the Delivery Coordinator.</p></li>
          <li><span className="font-semibold text-slate-900">3. Route return or warranty cases</span><p className="mt-1 text-slate-600">Review the request and documents; send product inspection to the responsible team.</p></li>
          <li><span className="font-semibold text-slate-900">4. Escalate payment/refund decisions</span><p className="mt-1 text-slate-600">Collect the customer's details and pass refund approval or payout to Finance/Manager.</p></li>
        </ol>
      </section>
    </div>
    <section className="mb-6 rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
      <h3 className="mb-3 text-sm font-bold uppercase tracking-wider text-slate-900">Open a work queue</h3>
      <DashboardActions items={[
        { label: "Support tickets", to: "/staff/support-tickets", icon: "Mail" },
        { label: "Return requests", to: "/staff/returns", icon: "RotateCcw" },
        { label: "Warranty claims", to: "/staff/warranty-claims", icon: "Shield" },
        { label: "Orders & delivery status", to: "/staff/orders", icon: "ShoppingBag" },
        { label: "Customer records", to: "/staff/customers", icon: "Users" },
      ]} />
    </section>
  </>
);

const ProcurementDashboard = ({ data }) => (
  <>
    <h2 className="mb-4 text-lg font-bold text-slate-900">Procurement pipeline</h2>
    <MetricCards data={data} keys={["requestsToConvert", "pendingPOs", "overduePurchaseOrders", "supplierDues", "pendingGRNs"]} />
    <div className="my-6"><DashboardQueue title="Requests to convert and supplier actions" items={data.workQueue} empty="No procurement work is queued." /></div>
    <DashboardActions items={data.quickActions} />
  </>
);

const ProductManagerDashboard = ({ data }) => (
  <>
    <h2 className="mb-4 text-lg font-bold text-slate-900">Product readiness</h2>
    <MetricCards data={data} keys={["draftProducts", "pendingProductApprovals", "missingProductData", "lowStock", "pendingPOs"]} />
    <div className="my-6"><DashboardQueue title="Drafts and catalog review" items={data.workQueue} empty="No product review work is queued." /></div>
    <DashboardActions items={data.quickActions} />
  </>
);

const MarketingDashboard = ({ data }) => (
  <>
    <h2 className="mb-4 text-lg font-bold text-slate-900">Campaign performance</h2>
    <MetricCards data={data} keys={["activeCampaigns", "coupons", "couponUsage"]} />
    <div className="my-6"><DashboardQueue title="Campaigns and coupon activity" items={data.workQueue} empty="No campaign work is queued." /></div>
    <DashboardActions items={data.quickActions} />
  </>
);

const SalesRepresentativeDashboard = ({ data }) => (
  <>
    <h2 className="mb-4 text-lg font-bold text-slate-900">My customers and sales</h2>
    <MetricCards data={data} keys={["myCustomers", "followUps", "overdueFollowUps"]} />
    <div className="my-6"><DashboardQueue title="Follow-ups and assigned customers" items={data.workQueue} empty="No follow-ups are queued." /></div>
    <DashboardActions items={data.quickActions} />
  </>
);

const BusinessOwnerDashboard = ({ data }) => (
  <>
    <h2 className="mb-4 text-lg font-bold text-slate-900">Business overview</h2>
    <MetricCards data={data} keys={["totalRevenue", "totalExpenses", "employees", "pendingApprovals", "pendingPurchases", "pendingRefunds"]} />
    <div className="my-6 grid gap-6 lg:grid-cols-2">
      {DashboardQueue({ title: "Approvals inbox", items: data.pendingApprovals, empty: "No approvals are waiting." })}
      {DashboardQueue({ title: "Business alerts", items: data.alerts, empty: "No active business alerts." })}
    </div>
  </>
);

const SuperAdminDashboard = ({ data }) => (
  <>
    <h2 className="mb-4 text-lg font-bold text-slate-900">System setup and health</h2>
    <MetricCards data={data} keys={["branches", "warehouses", "employees", "suspended"]} />
    <div className="my-6 grid gap-6 lg:grid-cols-2">
      {DashboardQueue({ title: "Setup actions", items: data.pendingApprovals, empty: "No setup actions are pending." })}
      {DashboardQueue({ title: "System alerts", items: data.alerts, empty: "No system alerts." })}
    </div>
    <DashboardActions items={data.quickActions} />
  </>
);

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

export function StaffDashboardContent({ employee, data, loading, error, onRefresh, menu = [] }) {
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
        <h2 className="text-lg font-bold text-slate-900 mb-2">Unable to load dashboard</h2>
        <p className="text-slate-500 mb-6">{error}</p>
        <button onClick={onRefresh} className="px-4 py-2 bg-[#0b132b] text-white rounded-xl text-sm font-medium hover:bg-[#111827]">
          Try again
        </button>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <p className="text-slate-600">No dashboard data available.</p>
      </div>
    );
  }

  const Dashboard = ROLE_DASHBOARDS[role] || ProductManagerDashboard;
  const roleTitle = role.replace(/\b\w/g, (character) => character.toUpperCase());
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
      <header className="mb-6 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{roleTitle} Workspace</h1>
          <p className="mt-1 text-sm text-slate-500">Welcome back, {employee?.name}. {scope.assignmentRequired ? "No active assignment is configured." : "Live operational records in your authorized scope."}</p>
        </div>
        <button onClick={onRefresh} className="flex shrink-0 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </header>
      {scope.assignmentRequired && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Ask an administrator to configure your branch, region, or warehouse assignment.
        </div>
      )}
      {data.totals?.costWarning && <div role="alert" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{data.totals.costWarning}</div>}
      <ErpNetwork menu={menu} />
      <Dashboard data={data} onRefresh={onRefresh} />
    </div>
  );
}

export default function StaffDashboard() {
  const { employee, menu } = useWorkspace();
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await API.get("/staff/dashboard");
      const payload = res.data?.data ?? res.data;
      setData(payload && typeof payload === "object" && !Array.isArray(payload) ? payload : {});
    } catch (err) {
      const status = err.response?.status;
      if (status === 403) {
        setError("You do not have permission to view this dashboard.");
      } else if (status === 401) {
        setError("Session expired. Please log in again.");
      } else if (!err.response) {
        setError("Cannot reach the server. Check that the backend is running, then try again.");
      } else {
        setError(err.response?.data?.message || "Unable to load dashboard.");
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  return (
    <StaffDashboardContent
      employee={employee}
      data={data}
      loading={loading}
      error={error}
      onRefresh={loadDashboard}
      menu={menu}
    />
  );
}
