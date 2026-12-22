import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import "../../index.css";
import { StaffDashboardContent } from "./_preview_StaffDashboard";

const kpi = (label, value, to) => ({ label, value, to });

const demoData = {
  generatedAt: new Date().toISOString(),
  kpis: {
    pendingOrders: kpi("Orders to Process", 2, "/staff/orders"),
    unassignedOrders: kpi("Unassigned Orders", 0, "/staff/orders?status=pending"),
    delayedOrders: kpi("Orders Delayed by SLA", 1, "/staff/orders"),
    failedDeliveries: kpi("Failed Deliveries", 0, "/staff/shipments"),
    shipmentsToDispatch: kpi("Shipments to Dispatch", 0, "/staff/shipments"),
    escalatedItems: kpi("Escalated Work", 2, "/staff/team?tab=stuck"),
    pendingOperationalReviews: kpi("Pending Operational Reviews", 1, "/staff/team?tab=reviews"),
    warehouseWorkload: kpi("Warehouse Workload", 3, "/staff/team"),
    deliveryCoordinatorWorkload: kpi("Delivery Coordinator Workload", 2, "/staff/shipments"),
  },
  controlTower: {
    warehouses: [{ _id: "w1", name: "Main Warehouse", manager: { name: "Warehouse Manager" } }],
    unassignedOrders: [],
    delayedOrders: [{ _id: "o1", orderNumber: "RYN-MXF179A23C89", orderStatus: "processing", reason: "Payment received (SSLCommerz)" }],
    failedDeliveries: [],
    dispatchPlan: [],
    escalatedItems: [
      { _id: "e1", title: "Order Processing Monitoring", taskNumber: "TASK-000006", assignedTo: { name: "DELIVERYCOORDINATOR@GMAIL.COM" } },
      { _id: "e2", title: "Daily Warehouse Stock Verification", taskNumber: "TASK-000002", assignedTo: { name: "WAREHOUSEMANAGER@GMAIL.COM" } },
    ],
    warehouseWorkload: [{ _id: "u1", name: "warehouseoperator@gmail.com", openTasks: 3 }],
    deliveryCoordinatorWorkload: [{ _id: "u2", name: "DELIVERYCOORDINATOR@GMAIL.COM", openTasks: 2 }],
  },
};

const employee = { name: "OPERATIONS_MANAGER", role: "operations-manager" };

createRoot(document.getElementById("root")).render(
  <MemoryRouter>
    <StaffDashboardContent employee={employee} data={demoData} loading={false} error={null} onRefresh={() => {}} />
  </MemoryRouter>,
);
