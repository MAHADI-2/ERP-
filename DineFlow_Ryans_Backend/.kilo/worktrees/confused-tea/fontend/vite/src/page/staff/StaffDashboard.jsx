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
  const [selectedOperator, setSelectedOperator] = useState("");
  const [selectedOrderIds, setSelectedOrderIds] = useState([]);
  const [coordinatorByShipment, setCoordinatorByShipment] = useState({});
  const [reasonByShipment, setReasonByShipment] = useState({});
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState("");
  const [actionMessage, setActionMessage] = useState("");

  const assignOrders = async (orderIds) => {
    if (!selectedWarehouse || !selectedOperator || !orderIds.length) return;
    setBusy(true);
    setActionError("");
    setActionMessage("");
    try {
      const path = orderIds.length === 1 ? "/staff/operations/orders/assign" : "/staff/operations/orders/bulk-assign";
      const body = orderIds.length === 1
        ? { orderId: orderIds[0], warehouseId: selectedWarehouse, operatorId: selectedOperator }
        : { orderIds, warehouseId: selectedWarehouse, operatorId: selectedOperator };
      await API.post(path, body);
      setSelectedOrderIds([]);
      setActionMessage(`Assigned ${orderIds.length} order${orderIds.length === 1 ? "" : "s"} to the selected warehouse and operator.`);
      await onRefresh();
    } catch (error) {
      setActionError(error.response?.data?.message || "Unable to assign the selected orders.");
    } finally {
      setBusy(false);
    }
  };

  const assignCoordinator = async (shipmentId) => {
    const coordinatorId = coordinatorByShipment[shipmentId];
    if (!coordinatorId) return;
    setBusy(true);
    setActionError("");
    setActionMessage("");
    try {
      await API.post(`/staff/operations/shipments/${shipmentId}/assign-coordinator`, { coordinatorId });
      setActionMessage("Shipment dispatch work assigned.");
      await onRefresh();
    } catch (error) {
      setActionError(error.response?.data?.message || "Unable to assign this shipment.");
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
      <MetricCards data={data} keys={["unassignedOrders", "delayedOrders", "failedDeliveries", "shipmentsToDispatch", "escalatedItems"]} />
      {actionError && <p role="alert" className="my-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{actionError}</p>}
      {actionMessage && <p role="status" className="my-4 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">{actionMessage}</p>}

      <section className="my-6 rounded-2xl border border-slate-200 bg-white p-5">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <div><h3 className="font-semibold text-slate-900">Unassigned orders</h3><p className="text-xs text-slate-500">Choose a warehouse and its operator, then assign one order or a selected batch.</p></div>
          <div className="flex flex-wrap gap-2">
            <select aria-label="Assignment warehouse" value={selectedWarehouse} onChange={(event) => setSelectedWarehouse(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Select warehouse</option>
              {(tower.warehouses || []).map((warehouse) => <option key={warehouse._id} value={warehouse._id}>{warehouse.name}</option>)}
            </select>
            <select aria-label="Warehouse operator" value={selectedOperator} onChange={(event) => setSelectedOperator(event.target.value)} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
              <option value="">Select operator</option>
              {(tower.operators || []).map((operator) => <option key={operator._id} value={operator._id}>{operator.name}</option>)}
            </select>
            <button type="button" disabled={busy || !selectedOrderIds.length || !selectedWarehouse || !selectedOperator} onClick={() => assignOrders(selectedOrderIds)} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Assign selected ({selectedOrderIds.length})</button>
          </div>
        </div>
        {safeObjects(tower.unassignedOrders).length ? (
          <ul className="divide-y divide-slate-100">{tower.unassignedOrders.map((order) => (
            <li key={order._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <label className="flex items-center gap-3">
                <input type="checkbox" checked={selectedOrderIds.includes(order._id)} onChange={() => toggleOrder(order._id)} />
                <span><span className="block font-medium text-slate-900">{order.orderNumber}</span><span className="text-xs text-slate-500">{order.orderStatus} · {fmtDate(order.createdAt)}</span></span>
              </label>
              <button type="button" disabled={busy || !selectedWarehouse || !selectedOperator} onClick={() => assignOrders([order._id])} className="rounded-lg border border-emerald-300 px-3 py-1.5 text-xs font-semibold text-emerald-700 disabled:opacity-50">Assign to operator</button>
            </li>
          ))}</ul>
        ) : <p className="py-4 text-center text-sm text-slate-500">No unassigned orders in your company scope.</p>}
      </section>

      <div className="my-6 grid gap-6 lg:grid-cols-2">
        {sectionCard(<span className="text-sm font-bold uppercase tracking-wider text-slate-900">Delayed orders (&gt;24 hours)</span>,
          safeObjects(tower.delayedOrders).length
            ? <ul className="divide-y divide-slate-100">{tower.delayedOrders.map((order) => <li key={order._id} className="py-3"><p className="font-medium text-slate-900">{order.orderNumber}</p><p className="text-xs text-slate-500">{order.orderStatus} · opened {fmtDate(order.createdAt)}</p></li>)}</ul>
            : <p className="py-4 text-center text-sm text-slate-500">No delayed orders.</p>)}
        {sectionCard(<span className="text-sm font-bold uppercase tracking-wider text-slate-900">Team workload</span>,
          safeObjects(tower.workload).length
            ? <ul className="divide-y divide-slate-100">{tower.workload.map((member) => <li key={member._id} className="flex justify-between py-3 text-sm"><span>{member.name} · {member.role}</span><strong>{member.openTasks} open</strong></li>)}</ul>
            : <p className="py-4 text-center text-sm text-slate-500">No active team members in scope.</p>)}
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
        <h3 className="mb-3 font-semibold text-slate-900">Shipments to dispatch</h3>
        {safeObjects(tower.shipmentsToDispatch).length ? <ul className="divide-y divide-slate-100">{tower.shipmentsToDispatch.map((shipment) => (
          <li key={shipment._id} className="flex flex-wrap items-center justify-between gap-3 py-3">
            <span><strong className="block text-slate-900">{shipment.shipmentNumber}</strong><span className="text-xs text-slate-500">{shipment.order?.orderNumber || "Order"} · {shipment.warehouse?.name || "Warehouse"}</span></span>
            <div className="flex gap-2">
              <select aria-label={`Coordinator for ${shipment.shipmentNumber}`} value={coordinatorByShipment[shipment._id] || ""} onChange={(event) => setCoordinatorByShipment((current) => ({ ...current, [shipment._id]: event.target.value }))} className="rounded-lg border border-slate-300 px-3 py-2 text-sm">
                <option value="">Select coordinator</option>
                {(tower.coordinators || []).map((coordinator) => <option key={coordinator._id} value={coordinator._id}>{coordinator.name}</option>)}
              </select>
              <button type="button" disabled={busy || !coordinatorByShipment[shipment._id]} onClick={() => assignCoordinator(shipment._id)} className="rounded-lg bg-emerald-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50">Assign</button>
            </div>
          </li>
        ))}</ul> : <p className="py-4 text-center text-sm text-slate-500">No shipments are waiting for dispatch assignment.</p>}
      </section>

      <div className="my-6 grid gap-6 lg:grid-cols-2">
        {sectionCard(<span className="text-sm font-bold uppercase tracking-wider text-slate-900">Escalated work</span>,
          safeObjects(tower.escalatedItems).length
            ? <ul className="divide-y divide-slate-100">{tower.escalatedItems.map((item) => <li key={item._id} className="py-3"><p className="font-medium text-slate-900">{item.title}</p><p className="text-xs text-slate-500">{item.taskNumber} · {item.assignedTo?.name || "Unassigned"}</p></li>)}</ul>
            : <p className="py-4 text-center text-sm text-slate-500">No escalated tasks.</p>)}
        {sectionCard(<span className="text-sm font-bold uppercase tracking-wider text-slate-900">Today&apos;s dispatch plan</span>,
          safeObjects(tower.dispatchPlan).length
            ? <ul className="divide-y divide-slate-100">{tower.dispatchPlan.map((shipment) => <li key={shipment._id} className="py-3"><p className="font-medium text-slate-900">{shipment.shipmentNumber} · {shipment.order?.orderNumber || "Order"}</p><p className="text-xs text-slate-500">{shipment.status} · {shipment.warehouse?.name || "Warehouse"} · {fmtDate(shipment.createdAt)}</p></li>)}</ul>
            : <p className="py-4 text-center text-sm text-slate-500">No shipments are on today&apos;s dispatch plan.</p>)}
      </div>
    </>
  );
};

const BranchManagerDashboard = ({ data }) => (
  <>
    <h2 className="mb-4 text-lg font-bold text-slate-900">Branch team today</h2>
    <MetricCards data={data} keys={["teamToday", "teamAttendance", "stuckWork", "overdueTasks", "todayRevenue", "todayOrders", "expensesToApprove"]} />
    <div className="my-6 grid gap-6 lg:grid-cols-2">
      {DashboardQueue({ title: "Expenses and approvals", items: data.pendingApprovals, empty: "No branch approvals are pending." })}
      {DashboardQueue({ title: "Stuck work", items: data.alerts, empty: "No branch alerts." })}
    </div>
    {sectionCard(<span className="text-sm font-bold uppercase tracking-wider text-slate-900">Team attendance and workload</span>,
      safeObjects(data.teamRoster).length
        ? <ul className="divide-y divide-slate-100">{data.teamRoster.map((member) => <li key={member._id} className="flex items-center justify-between gap-3 py-3 text-sm"><span>{member.name} · {member.role}</span><span className="text-right text-xs text-slate-500">{member.attendance?.checkedIn ? "Checked in" : "Not checked in"} · {member.openTasks || 0} open tasks · {member.overdueTasks || 0} overdue</span></li>)}</ul>
        : <p className="py-4 text-center text-sm text-slate-500">Team attendance is unavailable until a branch team is assigned.</p>)}
    <DashboardActions items={[
      { label: "Open team workload", to: "/staff/team", icon: "Users" },
      { label: "Review expenses", to: "/staff/expenses", icon: "Banknote" },
      { label: "Branch sales", to: "/staff/orders", icon: "TrendingUp" },
    ]} />
  </>
);

const WarehouseManagerDashboard = ({ data }) => (
  <>
    <h2 className="mb-4 text-lg font-bold text-slate-900">Warehouse floor and receiving</h2>
    <MetricCards data={data} keys={["expectedReceiving", "pendingGRNs", "lowStock", "outOfStock", "pendingTransfers", "returnInspection", "stockValue"]} />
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
    <h2 className="mb-4 text-lg font-bold text-slate-900">Customer care queue</h2>
    <MetricCards data={data} keys={["openTickets", "agingTickets", "openReturns", "openRefundRequests", "warrantyClaims"]} />
    <div className="my-6"><DashboardQueue title="Tickets, returns, and warranty claims" items={data.workQueue} empty="No customer cases are waiting." /></div>
    <DashboardActions items={data.quickActions} />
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
        <button onClick={loadDashboard} className="px-4 py-2 bg-[#0b132b] text-white rounded-xl text-sm font-medium hover:bg-[#111827]">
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
        <button onClick={loadDashboard} className="flex shrink-0 items-center gap-2 rounded-lg border border-slate-300 px-3 py-2 text-sm text-slate-700 hover:bg-slate-50">
          <RefreshCw className="h-4 w-4" /> Refresh
        </button>
      </header>
      {scope.assignmentRequired && (
        <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          Ask an administrator to configure your branch, region, or warehouse assignment.
        </div>
      )}
      {data.totals?.costWarning && <div role="alert" className="mb-6 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-800">{data.totals.costWarning}</div>}
      <Dashboard data={data} onRefresh={loadDashboard} />
    </div>
  );
}
