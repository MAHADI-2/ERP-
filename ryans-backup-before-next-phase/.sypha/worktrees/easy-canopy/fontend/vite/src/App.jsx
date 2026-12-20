import { useEffect } from "react";
import HomePage from "./page/HomePage";
import { Route, Routes, Navigate, Outlet, useParams, useNavigate } from "react-router-dom";
import Category from "./page/Category";
import ProductPage from "./page/ProductPage";
import BrandPage from "./page/BrandPage";
import BrandsPage from "./page/BrandsPage";
import TopCategories from "./componant/TopCategories";
import Navbar from "./componant/navbar";
import AllCacegorise from "./componant/AllCacegorise";
import Footer from "./componant/Footer";
import LoginPage from "./page/LoginPage";
import RelatedProductsPage from "./page/RelatedProductsPage";
import CartPage from "./page/CartPage";
import WishlistPage from "./page/WishlistPage";
import ProfilePage from "./page/ProfilePage";
import CheckoutPage from "./page/CheckoutPage";
import PaymentResultPage from "./page/PaymentResultPage";
import OrdersPage from "./page/OrdersPage";
import AdminDashboard from "./page/admin/AdminDashboard";
import AdminOrders from "./page/admin/AdminOrders";
import AdminInventory from "./page/admin/AdminInventory";
import AdminRegions from "./page/admin/AdminRegions";
import AdminRegionalDashboard from "./page/admin/AdminRegionalDashboard";
import AdminEmployees from "./page/admin/AdminEmployees";
import AdminCustomers from "./page/admin/AdminCustomers";
import AdminMarketing from "./page/admin/AdminMarketing";
import AdminFinance from "./page/admin/AdminFinance";
import AdminDirectives from "./page/admin/AdminDirectives";
import AdminSuppliers from "./page/admin/AdminSuppliers";
import AdminPurchaseRequests from "./page/admin/AdminPurchaseRequests";
import AdminPurchaseOrders from "./page/admin/AdminPurchaseOrders";
import AdminGRNs from "./page/admin/AdminGRNs";
import AdminSupplierPayments from "./page/admin/AdminSupplierPayments";
import AdminCouriers from "./page/admin/AdminCouriers";
import AdminShipments from "./page/admin/AdminShipments";
import AdminReturns from "./page/admin/AdminReturns";
import AdminWarrantyClaims from "./page/admin/AdminWarrantyClaims";
import TrackShipment from "./page/TrackShipment";
import ReturnRequestPage from "./page/ReturnRequestPage";
import AdminDrilldown from "./page/admin/AdminDrilldown";
import AdminRefunds from "./page/admin/AdminRefunds";
import AdminCodSettlements from "./page/admin/AdminCodSettlements";
import AdminReconciliation from "./page/admin/AdminReconciliation";
import AdminResource from "./page/admin/AdminResource";
import NotFound from "./page/NotFound";
import { WorkspaceProvider } from "./context/WorkspaceContext";
import { useAuth } from "./context/AuthContext";
import StaffLayout from "./componant/StaffLayout";
import StaffLogin from "./page/staff/StaffLogin";
import Staff403 from "./page/staff/Staff403";
import StaffDashboard from "./page/staff/StaffDashboard";
import ResourceList from "./page/staff/ResourceList";
import ResourceDetail from "./page/staff/ResourceDetail";
import AdminLayout from "./componant/AdminLayout";
import ErrorBoundary from "./componant/ErrorBoundary";
import AdminProducts from "./page/admin/AdminProducts";
import AdminSettings from "./page/admin/AdminSettings";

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

const StaffShell = ({ children }) => {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  useEffect(() => {
    if (!userInfo) navigate("/staff/login", { replace: true });
  }, [userInfo, navigate]);
  if (!userInfo) return <div className="flex h-screen items-center justify-center">Loading…</div>;
  return (
    <WorkspaceProvider>
      <StaffLayout>{children}</StaffLayout>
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
    const role = String(userInfo.role || "").toLowerCase();
    if (role === "user" || role === "customer") navigate("/", { replace: true });
  }, [userInfo, navigate]);
  if (!userInfo) return <div className="flex h-screen items-center justify-center">Loading…</div>;
  return <WorkspaceProvider><Outlet /></WorkspaceProvider>;
};

const ResourceListPage = () => {
  const { resource } = useParams();
  const cfg = RESOURCE_MAP[resource || ""] || { api: resource, title: resource };
  return <ResourceList resource={cfg.api} title={cfg.title} />;
};

const App = () => {
  return (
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
      </Route>

      {/* Admin routes (protected staff layout) */}
      <Route element={<AdminShell />}>
        <Route path="/admin" element={<ErrorBoundary fallback={<div className="max-w-md mx-auto px-4 py-20 text-center rounded-2xl border border-rose-200 bg-rose-50 p-6"><p className="text-sm text-rose-700 mb-4">Admin layout failed to load.</p><button onClick={() => window.location.reload()} className="px-4 py-2 bg-[#0b132b] text-white rounded-lg text-sm font-medium hover:bg-[#111827]">Refresh</button></div>}><AdminLayout /></ErrorBoundary>}>
          <Route index element={<AdminDashboard />} />
          <Route path="products" element={<AdminProducts />} />
          <Route path="orders" element={<AdminOrders />} />
          <Route path="employees" element={<AdminEmployees />} />
          <Route path="settings" element={<AdminSettings />} />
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
        <Route path="/staff/companies" element={<ResourceListPage />} />
        <Route path="/staff/branches" element={<ResourceListPage />} />
        <Route path="/staff/warehouses" element={<ResourceListPage />} />
        <Route path="/staff/departments" element={<ResourceListPage />} />
        <Route path="/staff/employees" element={<AdminEmployees />} />
        <Route path="/staff/roles-permissions" element={<ResourceListPage />} />
        <Route path="/staff/products" element={<AdminProducts />} />
        <Route path="/staff/categories-brands" element={<ResourceListPage />} />
        <Route path="/staff/inventory" element={<AdminInventory />} />
        <Route path="/staff/purchase" element={<ResourceListPage />} />
        <Route path="/staff/orders" element={<AdminOrders />} />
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
        <Route path="/staff/purchase-orders" element={<AdminPurchaseOrders />} />
        <Route path="/staff/payments" element={<ResourceListPage />} />
        <Route path="/staff/period-close" element={<ResourceListPage />} />
        <Route path="/staff/chart-of-accounts" element={<ResourceListPage />} />
        <Route path="/staff/journal-entries" element={<ResourceListPage />} />
        <Route path="/staff/reports" element={<ResourceListPage />} />
        <Route path="/staff/:resource" element={<ResourceListPage />} />
        <Route path="/staff/:resource/:id" element={<ResourceDetail />} />
      </Route>

      <Route path="*" element={<NotFound />} />
    </Routes>
  );
};

export default App;
