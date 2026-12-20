import { useEffect, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import {
  LayoutDashboard, ShoppingBag, Package, Truck, CreditCard, RotateCcw, Scan,
  Banknote, Mail, Users, Shield, Users as UsersIcon, BarChart3, TrendingUp,
  AlertTriangle, RefreshCw, Clock, List, CheckCircle, LogOut,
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
};
const resolveIcon = (name) => ICONS[name] || Package;

const CARD_TONES = [
  { bg: "from-emerald-400 to-teal-600", text: "text-white" },
  { bg: "from-sky-400 to-blue-600", text: "text-white" },
  { bg: "from-indigo-400 to-blue-700", text: "text-white" },
  { bg: "from-orange-400 to-amber-500", text: "text-white" },
  { bg: "from-fuchsia-500 to-purple-600", text: "text-white" },
  { bg: "from-rose-500 to-red-600", text: "text-white" },
  { bg: "from-cyan-400 to-sky-600", text: "text-white" },
  { bg: "from-violet-500 to-indigo-600", text: "text-white" },
];

const toneForKey = (key = "", label = "") => {
  if (/expense|refund|failed|outofstock|overdue|sent|suspended/i.test(`${key} ${label}`)) return CARD_TONES[5];
  if (/purchase|pending|approval|lowstock|grn|delayed|tax/i.test(`${key} ${label}`)) return CARD_TONES[3];
  if (/revenue|sales|collected|profit|stockvalue|todayrevenue|todaysales/i.test(`${key} ${label}`)) return CARD_TONES[0];
  if (/order|customer|ticket|shipment/i.test(`${key} ${label}`)) return CARD_TONES[1];
  if (/warehouse|branch|employee|team/i.test(`${key} ${label}`)) return CARD_TONES[2];
  return CARD_TONES[6];
};

const StatCard = ({ label, value, to, statKey, toneIndex = 0 }) => {
  const tone = toneForKey(statKey, label) || CARD_TONES[toneIndex % CARD_TONES.length];
  const iconName = /pendingCOD/i.test(statKey) ? "Banknote" : /pendingRefunds|refund/i.test(statKey) ? "RotateCcw" : /profit/i.test(label) ? "TrendingUp" : /stock|inventory/i.test(label) ? "Package" : /order/i.test(label) ? "ShoppingBag" : /employee|team/i.test(label) ? "Users" : "LayoutDashboard";
  const Icon = resolveIcon(iconName);
  return (
    <Link
      to={to || "#"}
      className={`group relative block min-h-[132px] overflow-hidden rounded-2xl bg-gradient-to-br ${tone.bg} ${tone.text} p-4 shadow-[0_12px_25px_rgba(15,23,42,0.12)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_16px_30px_rgba(15,23,42,0.18)]`}
      onClick={(e) => { if (!to) e.preventDefault(); }}
    >
      <div className="absolute -right-8 -top-8 h-28 w-28 rounded-full bg-white/15" aria-hidden="true" />
      <div className="absolute -bottom-10 -right-2 h-28 w-28 rounded-full bg-white/10" aria-hidden="true" />
      <div className="relative flex h-full flex-col justify-between">
        <div className="flex items-start justify-between gap-3">
          <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/90">{label}</p>
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/20 text-white ring-1 ring-white/25">
            <Icon className="h-4 w-4" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-4 text-2xl font-black leading-none tracking-tight">{value}</p>
        {to && <span className="mt-2 text-[11px] font-semibold text-white/80 transition group-hover:text-white">View details →</span>}
      </div>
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
  <div className="mb-6 overflow-hidden rounded-3xl border border-slate-200/80 bg-white shadow-[0_10px_28px_rgba(15,23,42,0.06)]">
    <div className="border-b border-slate-100 bg-gradient-to-r from-slate-50 to-white px-5 py-4">{header}</div>
    <div className="p-5">{body}</div>
  </div>
);

const MetricCards = ({ data, keys }) => {
  const kpis = data?.kpis && typeof data.kpis === "object" ? data.kpis : {};
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {keys.filter((key) => kpis[key]).map((key, index) => (
        <StatCard key={key} statKey={key} toneIndex={index} label={kpis[key].label} value={key === "grossProfit" && kpis[key].value == null ? "Cost missing" : fmtInt(kpis[key].value)} to={kpis[key].to} />
      ))}
    </div>
  );
};

const DashboardActions = ({ items = [] }) => (
  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
    {items.map((item, index) => <ActionItem key={`${item.label}-${index}`} label={item.label} to={item.to} icon={item.icon || "LayoutDashboard"} />)}
  </div>
);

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
    <div className="min-h-screen bg-slate-50/70 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-[1480px]">
      <header className="mb-6 flex items-start justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-emerald-600">Dashboard</p>
          <h1 className="mt-1 text-2xl font-bold text-slate-950 sm:text-3xl">{roleTitle} Workspace</h1>
          <p className="mt-1 text-sm text-slate-500">Welcome back, {employee?.name}. {scope.assignmentRequired ? "No active assignment is configured." : "Here is your live business overview."}</p>
        </div>
        <button onClick={onRefresh} className="flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50">
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </header>
      {scope.assignmentRequired && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Ask an administrator to configure your branch, region, or warehouse assignment.
        </div>
      )}
      {data.totals?.costWarning && <div role="alert" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{data.totals.costWarning}</div>}
      <Dashboard data={data} onRefresh={onRefresh} />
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
    />
  );
}
