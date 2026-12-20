import { lazy, Suspense } from "react";
import { Route, Routes, Navigate, Outlet, useLocation, useParams } from "react-router-dom";
import Navbar from "./componant/navbar";
import Footer from "./componant/Footer";
import ErrorBoundary from "./componant/ErrorBoundary";
import CustomerAssistantWidget from "./componant/CustomerAssistantWidget";
import { WorkspaceProvider } from "./context/WorkspaceContext";
import { useAuth } from "./context/AuthContext";
import { adminPathToStaffPath } from "./utils/adminRouteRedirect.js";

const HomePage = lazy(() => import("./page/HomePage"));
const Category = lazy(() => import("./page/Category"));
const ProductPage = lazy(() => import("./page/ProductPage"));
const BrandPage = lazy(() => import("./page/BrandPage"));
const BrandsPage = lazy(() => import("./page/BrandsPage"));
const TopCategories = lazy(() => import("./componant/TopCategories"));
const AllCacegorise = lazy(() => import("./componant/AllCacegorise"));
const LoginPage = lazy(() => import("./page/LoginPage"));
const RelatedProductsPage = lazy(() => import("./page/RelatedProductsPage"));
const CartPage = lazy(() => import("./page/CartPage"));
const WishlistPage = lazy(() => import("./page/WishlistPage"));
const ProfilePage = lazy(() => import("./page/ProfilePage"));
const CheckoutPage = lazy(() => import("./page/CheckoutPage"));
const PaymentResultPage = lazy(() => import("./page/PaymentResultPage"));
const OrdersPage = lazy(() => import("./page/OrdersPage"));
const TrackShipment = lazy(() => import("./page/TrackShipment"));
const ReturnRequestPage = lazy(() => import("./page/ReturnRequestPage"));
const AcceptInvite = lazy(() => import("./page/AcceptInvite"));
const SystemBuilder = lazy(() => import("./page/SystemBuilder"));
const NotFound = lazy(() => import("./page/NotFound"));

const AdminOrders = lazy(() => import("./page/admin/AdminOrders"));
const CreateOrder = lazy(() => import("./page/staff/CreateOrder"));
const AdminInventory = lazy(() => import("./page/admin/AdminInventory"));
const AdminRegions = lazy(() => import("./page/admin/AdminRegions"));
const AdminRegionalDashboard = lazy(() => import("./page/admin/AdminRegionalDashboard"));
const AdminEmployees = lazy(() => import("./page/admin/AdminEmployees"));
const AdminCustomers = lazy(() => import("./page/admin/AdminCustomers"));
const AdminMarketing = lazy(() => import("./page/admin/AdminMarketing"));
const AdminFinance = lazy(() => import("./page/admin/AdminFinance"));
const AdminDirectives = lazy(() => import("./page/admin/AdminDirectives"));
const AdminSuppliers = lazy(() => import("./page/admin/AdminSuppliers"));
const AdminPurchaseRequests = lazy(() => import("./page/admin/AdminPurchaseRequests"));
const AdminPurchaseOrders = lazy(() => import("./page/admin/AdminPurchaseOrders"));
const AdminGRNs = lazy(() => import("./page/admin/AdminGRNs"));
const AdminSupplierPayments = lazy(() => import("./page/admin/AdminSupplierPayments"));
const AdminCouriers = lazy(() => import("./page/admin/AdminCouriers"));
const AdminShipments = lazy(() => import("./page/admin/AdminShipments"));
const AdminReturns = lazy(() => import("./page/admin/AdminReturns"));
const AdminWarrantyClaims = lazy(() => import("./page/admin/AdminWarrantyClaims"));
const AdminDrilldown = lazy(() => import("./page/admin/AdminDrilldown"));
const AdminRefunds = lazy(() => import("./page/admin/AdminRefunds"));
const AdminCodSettlements = lazy(() => import("./page/admin/AdminCodSettlements"));
const AdminReconciliation = lazy(() => import("./page/admin/AdminReconciliation"));
const AdminResource = lazy(() => import("./page/admin/AdminResource"));
const AdminProducts = lazy(() => import("./page/admin/AdminProducts"));
const AdminSettings = lazy(() => import("./page/admin/AdminSettings"));
const ResourceList = lazy(() => import("./page/staff/ResourceList").then((m) => ({ default: m.ResourceList })));
const AdminRolesPermissions = lazy(() => import("./page/admin/AdminRolesPermissions"));
const AdminCategoriesBrands = lazy(() => import("./page/admin/AdminCategoriesBrands"));
const Attendance = lazy(() => import("./page/admin/Attendance"));
const Payroll = lazy(() => import("./page/admin/Payroll"));
const ChartOfAccounts = lazy(() => import("./page/admin/ChartOfAccounts"));
const JournalEntries = lazy(() => import("./page/admin/JournalEntries"));

const StaffLayout = lazy(() => import("./componant/StaffLayout"));
const StaffLogin = lazy(() => import("./page/staff/StaffLogin"));
const Staff403 = lazy(() => import("./page/staff/Staff403"));
const StaffDashboard = lazy(() => import("./page/staff/StaffDashboard"));
const AnalyticsDashboard = lazy(() => import("./page/staff/AnalyticsDashboard"));
const ERPNetworkDashboard = lazy(() => import("./page/staff/ERPNetworkDashboard"));
const ResourceDetail = lazy(() => import("./page/staff/ResourceDetail"));
const PurchaseRequestDetail = lazy(() => import("./page/staff/PurchaseRequestDetail"));
const BarcodeLabels = lazy(() => import("./page/staff/BarcodeLabels"));
const BarcodeWorkflow = lazy(() => import("./page/staff/BarcodeWorkflow"));
const StaffExpenses = lazy(() => import("./page/staff/StaffExpenses"));
const StaffReports = lazy(() => import("./page/staff/StaffReports"));
const TeamMonitor = lazy(() => import("./page/staff/TeamMonitor"));
const TaskDetail = lazy(() => import("./page/staff/TaskDetail"));
const WorkOverview = lazy(() => import("./page/staff/WorkOverview"));
const CustomerFollowUp = lazy(() => import("./page/staff/CustomerFollowUp"));
const DeliveryFollowUp = lazy(() => import("./page/staff/DeliveryFollowUp"));
const DispatchAssignments = lazy(() => import("./page/staff/DispatchAssignments"));
const SupportDesk = lazy(() => import("./page/staff/SupportDesk"));
const CoreCommercialWorkspace = lazy(() => import("./page/staff/CoreCommercialWorkspace"));
const PosRegister = lazy(() => import("./page/staff/PosRegister"));

const RESOURCE_MAP = {
  products: { api: "products", title: "Products" },
  "categories-brands": { api: "categories", title: "Categories & Brands" },
  inventory: { api: "inventory", title: "Inventory" },
  purchase: { api: "purchase-requests", title: "Purchase Requests" },
  "purchase-requests": { api: "purchase-requests", title: "Purchase Requests" },
  "purchase-orders": { api: "purchase-orders", title: "Purchase Orders" },
  grns: { api: "grns", title: "Goods Received Notes" },
  orders: { api: "orders/admin/all", title: "Orders" },
  shipments: { api: "shipments", title: "Shipments" },
  finance: { api: "finance/comprehensive", title: "Finance" },
  refunds: { api: "refunds", title: "Refunds" },
  "cod-settlements": { api: "cod-settlements", title: "COD Settlements" },
  returns: { api: "returns", title: "Returns" },
  "warranty-claims": { api: "warranty/admin/all", title: "Warranty Claims" },
  suppliers: { api: "suppliers", title: "Suppliers" },
  expenses: { api: "expenses", title: "Expenses" },
  coupons: { api: "coupons", title: "Coupons" },
  customers: { api: "customers", title: "Customers" },
  "support-tickets": { api: "support-tickets", title: "Support Tickets" },
  marketing: { api: "campaigns", title: "Marketing Campaigns" },
  directives: { api: "directives", title: "Internal Directives" },
  "audit-log": { api: "audit-logs", title: "Audit Log" },
  companies: { api: "companies", title: "Companies" },
  branches: { api: "branches", title: "Branches" },
  warehouses: { api: "regions/warehouses", title: "Warehouses" },
  departments: { api: "departments", title: "Departments" },
  employees: { api: "employees", title: "Employees" },
  "roles-permissions": { api: "permissions", title: "Roles & Permissions" },
  settings: { api: "settings", title: "System Settings" },
  "chart-of-accounts": { api: "chart-of-accounts", title: "Chart of Accounts" },
  "journal-entries": { api: "journal-entries", title: "Journal Entries" },
  couriers: { api: "couriers", title: "Courier Providers" },
  "stock-transfers": { api: "inventory", title: "Stock Transfers" },
  "stock-adjustments": { api: "inventory/movements", title: "Stock Movements" },
  "pick-list": { api: "picking-instructions", title: "Pick List" },
  pack: { api: "orders/admin/all", title: "Pack Queue" },
  dispatch: { api: "shipments", title: "Dispatch Queue" },
  reports: { api: "staff/reports", title: "Reports" },
  "period-close": { api: "staff/period-close", title: "Period Close" },
  payments: { api: "staff/payments", title: "Payments" },
  visits: { api: "staff/visits", title: "Customer Visits" },
  targets: { api: "staff/targets", title: "Sales Targets" },
  tasks: { api: "tasks", title: "My Tasks" },
  notifications: { api: "notifications", title: "Notifications" },
};

const StorefrontLayout = () => (
  <div className="flex min-h-screen flex-col">
    <ErrorBoundary>
      <Navbar />
    </ErrorBoundary>
    <main className="flex-1">
      <Outlet />
    </main>
    <Footer />
    <CustomerAssistantWidget />
  </div>
);

const StaffShell = () => {
  const { userInfo } = useAuth();
  const location = useLocation();
  if (!userInfo) {
    return location.pathname === "/staff/login"
      ? <Outlet />
      : <Navigate to="/staff/login" replace />;
  }
  if (location.pathname === "/staff/login") {
    return <Navigate to="/staff/dashboard" replace />;
  }
  return (
    <WorkspaceProvider>
      <StaffLayout />
    </WorkspaceProvider>
  );
};

const AdminToStaffRedirect = () => {
  const location = useLocation();
  return (
    <Navigate
      to={{
        pathname: adminPathToStaffPath(location.pathname),
        search: location.search,
        hash: location.hash,
      }}
      replace
    />
  );
};

const StaffDashboardPage = () => {
  return <StaffDashboard />;
};

const ResourceListPage = () => {
  const { resource: routeResource } = useParams();
  const location = useLocation();
  const pathResource = location.pathname.split("/").filter(Boolean).at(-1);
  const resource = routeResource || pathResource;
  const cfg = RESOURCE_MAP[resource || ""] || { api: resource, title: resource };
  return <ResourceList resource={cfg.api} title={cfg.title} />;
};

const ResourceDetailPage = () => {
  const { resource } = useParams();
  const cfg = RESOURCE_MAP[resource || ""] || { api: resource, title: resource };
  return <ResourceDetail resource={resource} api={cfg.api} title={cfg.title} />;
};

const App = () => {
  return (
    <Suspense fallback={<div className="flex min-h-screen items-center justify-center text-sm text-slate-500">Loading…</div>}>
      <Routes>
      {/* Storefront */}
      <Route element={<StorefrontLayout />}>
        <Route index element={<HomePage />} />
        <Route path="category/:slug" element={<Category />} />
        <Route path="product/:slug" element={<ProductPage />} />
        <Route path="related-products/:slug" element={<RelatedProductsPage />} />
        <Route path="cart" element={<CartPage />} />
        <Route path="checkout" element={<CheckoutPage />} />
        <Route path="payment/success" element={<PaymentResultPage status="success" />} />
        <Route path="payment/fail" element={<PaymentResultPage status="fail" />} />
        <Route path="payment/cancel" element={<PaymentResultPage status="cancel" />} />
        <Route path="wishlist" element={<WishlistPage />} />
        <Route path="profile" element={<ProfilePage />} />
        <Route path="orders" element={<OrdersPage />} />
        <Route path="system-builder" element={<Navigate to="/system-builder/pc" replace />} />
        <Route path="system-builder/:builderType/share/:code" element={<SystemBuilder />} />
        <Route path="system-builder/:builderType" element={<SystemBuilder />} />
        <Route path="brands" element={<BrandsPage />} />
        <Route path="brand/:slug" element={<BrandPage />} />
        <Route path="top-categories" element={<TopCategories />} />
        <Route path="top-categories/:slug" element={<TopCategories />} />
        <Route path="categories" element={<AllCacegorise />} />
        <Route path="all-categories" element={<AllCacegorise />} />
        <Route path="register" element={<LoginPage />} />
        <Route path="login" element={<LoginPage />} />
        <Route path="track/:trackingNumber" element={<TrackShipment />} />
        <Route path="returns/request" element={<ReturnRequestPage />} />
        <Route path="auth/accept-invite" element={<AcceptInvite />} />
      </Route>

      <Route path="/admin" element={<AdminToStaffRedirect />} />
      <Route path="/admin/*" element={<AdminToStaffRedirect />} />

      {/* Staff portal */}
      <Route element={<StaffShell />}>
        <Route path="/staff" element={<Navigate to="/staff/dashboard" replace={true} />} />
        <Route path="/staff/login" element={<StaffLogin />} />
        <Route path="/staff/403" element={<Staff403 />} />
        <Route path="/staff/dashboard" element={<StaffDashboardPage />} />
        <Route path="/staff/analytics-dashboard" element={<AnalyticsDashboard />} />
        <Route path="/staff/erp-network-dashboard" element={<ERPNetworkDashboard />} />
        <Route path="/staff/dashboard/orders/:metric" element={<AdminDrilldown kind="orders" />} />
        <Route path="/staff/dashboard/inventory/:metric" element={<AdminDrilldown kind="inventory" />} />
        <Route path="/staff/dashboard/customers/:metric" element={<AdminDrilldown kind="customers" />} />
        <Route path="/staff/profile" element={<ProfilePage />} />
        <Route path="/staff/settings" element={<AdminSettings />} />
        <Route path="/staff/companies" element={<AdminResource resource="companies" />} />
        <Route path="/staff/branches" element={<AdminResource resource="branches" />} />
        <Route path="/staff/warehouses" element={<AdminResource resource="warehouses" />} />
        <Route path="/staff/departments" element={<AdminResource resource="departments" />} />
        <Route path="/staff/employees" element={<AdminEmployees />} />
        <Route path="/staff/employees/invite" element={<AdminEmployees />} />
        <Route path="/staff/employees/invites" element={<AdminEmployees />} />
        <Route path="/staff/roles-permissions" element={<AdminRolesPermissions />} />
        <Route path="/staff/regions" element={<AdminRegions />} />
        <Route path="/staff/regions/:regionType/:regionId" element={<AdminRegionalDashboard />} />
        <Route path="/staff/regions/divisions" element={<AdminResource resource="divisions" />} />
        <Route path="/staff/regions/districts" element={<AdminResource resource="districts" />} />
        <Route path="/staff/regions/upazilas" element={<AdminResource resource="upazilas" />} />
        <Route path="/staff/currencies" element={<AdminResource resource="currencies" />} />
        <Route path="/staff/taxes" element={<AdminResource resource="taxes" />} />
        <Route path="/staff/countries" element={<AdminResource resource="countries" />} />
        <Route path="/staff/shipping-zones" element={<AdminResource resource="shipping-zones" />} />
        <Route path="/staff/products" element={<AdminProducts />} />
        <Route path="/staff/barcodes" element={<BarcodeLabels />} />
        <Route path="/staff/categories-brands" element={<AdminCategoriesBrands />} />
        <Route path="/staff/inventory" element={<AdminInventory />} />
        <Route path="/staff/inventory/movements" element={<AdminInventory />} />
        <Route path="/staff/purchase" element={<AdminPurchaseRequests />} />
        <Route path="/staff/orders" element={<AdminOrders />} />
        <Route path="/staff/orders/create" element={<CreateOrder />} />
        <Route path="/staff/shipments" element={<AdminShipments />} />
        <Route path="/staff/finance" element={<AdminFinance />} />
        <Route path="/staff/refunds" element={<AdminRefunds />} />
        <Route path="/staff/cod-settlements" element={<AdminCodSettlements />} />
        <Route path="/staff/returns" element={<AdminReturns />} />
        <Route path="/staff/warranty-claims" element={<AdminWarrantyClaims />} />
        <Route path="/staff/suppliers" element={<AdminSuppliers />} />
        <Route path="/staff/expenses" element={<StaffExpenses />} />
        <Route path="/staff/coupons" element={<ResourceListPage />} />
        <Route path="/staff/customers" element={<AdminCustomers />} />
        <Route path="/staff/support-tickets" element={<SupportDesk />} />
        <Route path="/staff/commercial-documents" element={<CoreCommercialWorkspace />} />
        <Route path="/staff/serialized-items" element={<CoreCommercialWorkspace />} />
        <Route path="/staff/pos" element={<PosRegister />} />
        <Route path="/staff/marketing" element={<AdminMarketing />} />
        <Route path="/staff/directives" element={<AdminDirectives />} />
        <Route path="/staff/audit-log" element={<ResourceListPage />} />
        <Route path="/staff/pick-list" element={<BarcodeWorkflow initialPhase="pick" />} />
        <Route path="/staff/pack" element={<BarcodeWorkflow initialPhase="pack" />} />
        <Route path="/staff/grns" element={<AdminGRNs />} />
        <Route path="/staff/dispatch" element={<ResourceListPage />} />
        <Route path="/staff/dispatch-assignments" element={<DispatchAssignments />} />
        <Route path="/staff/stock-transfers" element={<ResourceListPage />} />
        <Route path="/staff/stock-adjustments" element={<ResourceListPage />} />
        <Route path="/staff/couriers" element={<AdminCouriers />} />
        <Route path="/staff/supplier-payments" element={<AdminSupplierPayments />} />
        <Route path="/staff/reconciliation" element={<AdminReconciliation />} />
        <Route path="/staff/visits" element={<ResourceListPage />} />
        <Route path="/staff/targets" element={<ResourceListPage />} />
        <Route path="/staff/purchase-requests" element={<AdminPurchaseRequests />} />
        <Route path="/staff/purchase-requests/:id" element={<PurchaseRequestDetail />} />
        <Route path="/staff/purchase-orders" element={<AdminPurchaseOrders />} />
        <Route path="/staff/payments" element={<ResourceListPage />} />
        <Route path="/staff/period-close" element={<ResourceListPage />} />
        <Route path="/staff/attendance" element={<Attendance />} />
        <Route path="/staff/work-overview" element={<WorkOverview />} />
        <Route path="/staff/payroll" element={<Payroll />} />
        <Route path="/staff/chart-of-accounts" element={<ChartOfAccounts />} />
        <Route path="/staff/journal-entries" element={<JournalEntries />} />
        <Route path="/staff/reports" element={<StaffReports />} />
        <Route path="/staff/team" element={<TeamMonitor />} />
        <Route path="/staff/team/:employeeId" element={<TeamMonitor />} />
        <Route path="/staff/my-work" element={<TeamMonitor self />} />
        <Route path="/staff/tasks/:id" element={<TaskDetail />} />
        <Route path="/staff/customer-follow-up" element={<CustomerFollowUp />} />
        <Route path="/staff/delivery-follow-up" element={<DeliveryFollowUp />} />
        <Route path="/staff/:resource" element={<ResourceListPage />} />
        <Route path="/staff/:resource/:id" element={<ResourceDetailPage />} />
      </Route>

      <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
};

export default App;
