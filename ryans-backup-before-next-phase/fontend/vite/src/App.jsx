import { lazy, Suspense, useEffect } from "react";
import { Route, Routes, Navigate, Outlet, useLocation, useParams, useNavigate } from "react-router-dom";
import Navbar from "./componant/navbar";
import Footer from "./componant/Footer";
import { WorkspaceProvider } from "./context/WorkspaceContext";
import { useAuth } from "./context/AuthContext";
import AdminLayout from "./componant/AdminLayout";
import ErrorBoundary from "./componant/ErrorBoundary";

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
const NotFound = lazy(() => import("./page/NotFound"));

const AdminDashboard = lazy(() => import("./page/admin/AdminDashboard"));
const AdminOrders = lazy(() => import("./page/admin/AdminOrders"));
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
const ResourceDetail = lazy(() => import("./page/staff/ResourceDetail"));
const PurchaseRequestDetail = lazy(() => import("./page/staff/PurchaseRequestDetail"));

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
    <Navbar />
    <main className="flex-1">
      <Outlet />
    </main>
    <Footer />
  </div>
);

const normalizeRole = (role) =>
  String(role || "").trim().toLowerCase().replace(/[_\s]+/g, "-");
const isAdminRole = (role) => ["admin", "super-admin"].includes(normalizeRole(role));

const StaffShell = () => {
  const { userInfo } = useAuth();
  const location = useLocation();
  if (!userInfo) {
    return location.pathname === "/staff/login"
      ? <Outlet />
      : <Navigate to="/staff/login" replace />;
  }
  if (isAdminRole(userInfo.role)) return <Navigate to="/admin" replace />;
  return (
    <WorkspaceProvider>
      <StaffLayout />
    </WorkspaceProvider>
  );
};

const AdminShell = () => {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (!userInfo) {
      navigate("/login", { replace: true });
      return;
    }
    const role = normalizeRole(userInfo.role);
    if (role === "user" || role === "customer") navigate("/", { replace: true });
  }, [userInfo, navigate]);
  if (!userInfo) return <div className="flex h-screen items-center justify-center">Loading…</div>;
  return <WorkspaceProvider><Outlet /></WorkspaceProvider>;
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

      {/* Admin routes (protected staff layout) */}
      <Route element={<AdminShell />}>
        <Route path="/admin" element={<ErrorBoundary fallback={<div className="max-w-md mx-auto px-4 py-20 text-center rounded-2xl border border-rose-200 bg-rose-50 p-6"><p className="text-sm text-rose-700 mb-4">Admin layout failed to load.</p><button onClick={() => window.location.reload()} className="px-4 py-2 bg-[#0b132b] text-white rounded-lg text-sm font-medium hover:bg-[#111827]">Refresh</button></div>}><AdminLayout /></ErrorBoundary>}>
          <Route index element={<AdminDashboard />} />
            <Route path="dashboard" element={<AdminDashboard />} />
          <Route path="products" element={<AdminProducts />} />
          <Route path="orders" element={<AdminOrders />} />
          <Route path="employees" element={<AdminEmployees />} />
          <Route path="settings" element={<AdminSettings />} />
          <Route path="attendance" element={<Attendance />} />
          <Route path="payroll" element={<Payroll />} />
          <Route path="chart-of-accounts" element={<ChartOfAccounts />} />
          <Route path="journal-entries" element={<JournalEntries />} />
        </Route>

        <Route path="/admin/inventory" element={<AdminInventory />} />
        <Route path="/admin/regions" element={<AdminRegions />} />
        <Route path="/admin/regions/:regionType/:regionId" element={<AdminRegionalDashboard />} />
        <Route path="/admin/customers" element={<AdminCustomers />} />
        <Route path="/admin/marketing" element={<AdminMarketing />} />
        <Route path="/admin/finance" element={<AdminFinance />} />
        <Route path="/admin/directives" element={<AdminDirectives />} />
        <Route path="/admin/suppliers" element={<AdminSuppliers />} />
        <Route path="/admin/purchase-requests" element={<AdminPurchaseRequests />} />
        <Route path="/admin/purchase-orders" element={<AdminPurchaseOrders />} />
        <Route path="/admin/grns" element={<AdminGRNs />} />
        <Route path="/admin/supplier-payments" element={<AdminSupplierPayments />} />
        <Route path="/admin/couriers" element={<AdminCouriers />} />
        <Route path="/admin/shipments" element={<AdminShipments />} />
        <Route path="/admin/returns" element={<AdminReturns />} />
        <Route path="/admin/warranty-claims" element={<AdminWarrantyClaims />} />
        <Route path="/admin/dashboard/orders/:metric" element={<AdminDrilldown kind="orders" />} />
        <Route path="/admin/dashboard/inventory/:metric" element={<AdminDrilldown kind="inventory" />} />
        <Route path="/admin/dashboard/customers/:metric" element={<AdminDrilldown kind="customers" />} />
        <Route path="/admin/refunds" element={<AdminRefunds />} />
        <Route path="/admin/cod-settlements" element={<AdminCodSettlements />} />
        <Route path="/admin/reconciliation" element={<AdminReconciliation />} />

        {/* Company configuration (Phase 1) */}
        <Route path="/admin/companies" element={<AdminResource resource="companies" />} />
        <Route path="/admin/branches" element={<AdminResource resource="branches" />} />
        <Route path="/admin/warehouses" element={<AdminResource resource="warehouses" />} />
        <Route path="/admin/departments" element={<AdminResource resource="departments" />} />
        <Route path="/admin/currencies" element={<AdminResource resource="currencies" />} />
        <Route path="/admin/taxes" element={<AdminResource resource="taxes" />} />
        <Route path="/admin/countries" element={<AdminResource resource="countries" />} />
        <Route path="/admin/shipping-zones" element={<AdminResource resource="shipping-zones" />} />
        <Route path="/admin/regions/divisions" element={<AdminResource resource="divisions" />} />
        <Route path="/admin/regions/districts" element={<AdminResource resource="districts" />} />
        <Route path="/admin/regions/upazilas" element={<AdminResource resource="upazilas" />} />
      </Route>

      {/* Staff portal */}
      <Route element={<StaffShell />}>
        <Route path="/staff" element={<Navigate to="/staff/dashboard" replace={true} />} />
        <Route path="/staff/login" element={<StaffLogin />} />
        <Route path="/staff/403" element={<Staff403 />} />
        <Route path="/staff/dashboard" element={<StaffDashboard />} />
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
        <Route path="/staff/products" element={<AdminProducts />} />
        <Route path="/staff/categories-brands" element={<AdminCategoriesBrands />} />
        <Route path="/staff/inventory" element={<AdminInventory />} />
        <Route path="/staff/inventory/movements" element={<AdminInventory />} />
        <Route path="/staff/purchase" element={<AdminPurchaseRequests />} />
        <Route path="/staff/orders" element={<AdminOrders />} />
        <Route path="/staff/orders/create" element={<AdminOrders />} />
        <Route path="/staff/shipments" element={<AdminShipments />} />
        <Route path="/staff/finance" element={<AdminFinance />} />
        <Route path="/staff/refunds" element={<AdminRefunds />} />
        <Route path="/staff/cod-settlements" element={<AdminCodSettlements />} />
        <Route path="/staff/returns" element={<AdminReturns />} />
        <Route path="/staff/warranty-claims" element={<AdminWarrantyClaims />} />
        <Route path="/staff/suppliers" element={<AdminSuppliers />} />
        <Route path="/staff/expenses" element={<ResourceListPage />} />
        <Route path="/staff/coupons" element={<ResourceListPage />} />
        <Route path="/staff/customers" element={<AdminCustomers />} />
        <Route path="/staff/support-tickets" element={<ResourceListPage />} />
        <Route path="/staff/marketing" element={<AdminMarketing />} />
        <Route path="/staff/directives" element={<AdminDirectives />} />
        <Route path="/staff/audit-log" element={<ResourceListPage />} />
        <Route path="/staff/pick-list" element={<ResourceListPage />} />
        <Route path="/staff/pack" element={<ResourceListPage />} />
        <Route path="/staff/grns" element={<AdminGRNs />} />
        <Route path="/staff/dispatch" element={<ResourceListPage />} />
        <Route path="/staff/stock-transfers" element={<ResourceListPage />} />
        <Route path="/staff/stock-adjustments" element={<ResourceListPage />} />
        <Route path="/staff/couriers" element={<AdminCouriers />} />
        <Route path="/staff/visits" element={<ResourceListPage />} />
        <Route path="/staff/targets" element={<ResourceListPage />} />
        <Route path="/staff/purchase-requests" element={<AdminPurchaseRequests />} />
        <Route path="/staff/purchase-requests/:id" element={<PurchaseRequestDetail />} />
        <Route path="/staff/purchase-orders" element={<AdminPurchaseOrders />} />
        <Route path="/staff/payments" element={<ResourceListPage />} />
        <Route path="/staff/period-close" element={<ResourceListPage />} />
        <Route path="/staff/attendance" element={<Attendance />} />
        <Route path="/staff/payroll" element={<Payroll />} />
        <Route path="/staff/chart-of-accounts" element={<ChartOfAccounts />} />
        <Route path="/staff/journal-entries" element={<JournalEntries />} />
        <Route path="/staff/reports" element={<ResourceListPage />} />
        <Route path="/staff/:resource" element={<ResourceListPage />} />
        <Route path="/staff/:resource/:id" element={<ResourceDetailPage />} />
      </Route>

      <Route path="*" element={<NotFound />} />
      </Routes>
    </Suspense>
  );
};

export default App;
