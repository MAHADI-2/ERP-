import { useState, useEffect, useRef, useCallback } from "react";
import { Link, useNavigate, useSearchParams, useLocation } from "react-router-dom";
import API from "../services/api";
import {
  Menu,
  X,
  Phone,
  Headphones,
  Tag,
  Sparkles,
  Store,
  Search,
  Cpu,
  ShoppingBag,
  Heart,
  Repeat,
  User,
  UserCircle,
  User2,
  LogOut,
  Shield,
  LayoutDashboard,
  Settings,
  Users,
  Truck,
  CreditCard,
  Percent,
  Bell,
  Package,
  Banknote,
  RotateCcw,
  ShieldAlert,
  Building,
  Building2,
  Warehouse,
  List,
  Coins,
  Globe,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import MegaMenu from "./MegaMenu";

const categories = [
    { name: "Laptop", slug: "laptop" },
    { name: "PC and Server", slug: "pc-and-server" },
    { name: "Gaming", slug: "gaming" },
    { name: "Monitor", slug: "monitor" },
    { name: "TV", slug: "tv" },
    { name: "Tablet", slug: "tablet" },
    { name: "Mobile Phone", slug: "mobile" },
    { name: "Gadget", slug: "gadget" },
    { name: "Printer", slug: "printer" },
    { name: "Camera", slug: "camera" },
    { name: "Security", slug: "security" },
    { name: "Network", slug: "network" },
    { name: "Sound", slug: "sound" },
    { name: "Office Items", slug: "office-items" },
    { name: "Accessories", slug: "accessories" },
    { name: "Software", slug: "software" },
    { name: "Appliances", slug: "appliances" },
];

const Navbar = () => {
  const [isOpen, setIsOpen] = useState(false);
  const [searchParams] = useSearchParams();
  const [searchTerm, setSearchTerm] = useState(searchParams.get("search") || "");
  const [menuNodes, setMenuNodes] = useState([]);
  const [activeIndex, setActiveIndex] = useState(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [cartCount, setCartCount] = useState(0);
  const [wishlistCount, setWishlistCount] = useState(0);
  const hoverTimer = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { userInfo, logout } = useAuth();

  const resolveImage = (url) => {
    if (!url) return null;
    if (/^https?:\/\//i.test(url)) return url;
    const base = import.meta.env.VITE_API_BASE_URL;
    const origin = base ? base.replace(/\/api\/v1.*$/, "") : "";
    return origin ? `${origin}${url}` : null;
  };

  useEffect(() => {
    if (!userInfo) {
      setCartCount(0);
      setWishlistCount(0);
      return;
    }
    const refreshCartCount = () => API.get("/cart")
      .then((r) => setCartCount(r.data.data?.itemCount || 0))
      .catch(() => setCartCount(0));
    refreshCartCount();
    API.get("/wishlist")
      .then((r) => setWishlistCount(Array.isArray(r.data.data) ? r.data.data.length : 0))
      .catch(() => setWishlistCount(0));
    window.addEventListener("cart:updated", refreshCartCount);
    return () => window.removeEventListener("cart:updated", refreshCartCount);
  }, [userInfo]);

  const handleSearch = (e) => {
    e.preventDefault();
    if (searchTerm.trim()) {
      navigate(`/?search=${encodeURIComponent(searchTerm.trim())}`);
    } else {
      navigate(`/`);
    }
  };

  // Fetch mega menu data once; silent fallback on failure.
  useEffect(() => {
    API.get("/categories/menu")
      .then((res) => {
        const data = Array.isArray(res.data?.data) ? res.data.data : [];
        setMenuNodes(data);
      })
      .catch(() => setMenuNodes([]));
  }, []);

  // Close panel on route change and Escape.
  useEffect(() => {
    setActiveIndex(null);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") setActiveIndex(null);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      if (hoverTimer.current) clearTimeout(hoverTimer.current);
    };
  }, []);

  const findNode = (name) => {
    if (!menuNodes) return null;
    return menuNodes.find((n) => n.name && n.name.toLowerCase() === name.toLowerCase());
  };

  const clearClose = useCallback(() => {
    if (hoverTimer.current) {
      clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
  }, []);

  const scheduleClose = useCallback(() => {
    hoverTimer.current = setTimeout(() => setActiveIndex(null), 120);
  }, []);

  const openMenu = useCallback((i) => {
    clearClose();
    setActiveIndex(i);
  }, [clearClose]);

  const activeCat = activeIndex !== null ? categories[activeIndex] : null;
  const activeNode = activeCat ? findNode(activeCat.name) : null;
  const hasDropdown = activeNode ? !!(activeNode.children?.length || activeNode.brands?.length) : false;

  // ---------- Admin Dashboard Navigation ----------
  if (userInfo?.role === "admin") {
    return <AdminNavbar userInfo={userInfo} logout={logout} navigate={navigate} />;
  }

  return (
    <header className="w-full shadow-md sticky top-0 z-50">
      {/* ১. Top Header Bar */}
      <div className="bg-[#0b132b] border-b border-slate-800 text-slate-300 text-xs py-1 px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-wrap justify-between items-center gap-y-2">
          <div className="flex items-center">
            <a href="tel:16810" className="flex items-center gap-2 hover:text-white transition-colors">
              <Phone className="w-3.5 h-3.5 text-emerald-400" />
              <span className="font-medium">16810</span>
            </a>
          </div>
          <div className="flex items-center gap-5 sm:gap-7">
            <a href="tel:16810" className="flex items-center gap-1.5 hover:text-white transition-colors">
              <Headphones className="w-3.5 h-3.5 text-slate-400" />
              <span>Support</span>
            </a>
            <Link to="/offers" className="flex items-center gap-1.5 hover:text-white transition-colors">
              <Tag className="w-3.5 h-3.5 text-slate-400" />
              <span>Offer</span>
            </Link>
            <Link to="/new-arrival" className="flex items-center gap-1.5 hover:text-white transition-colors">
              <Sparkles className="w-3.5 h-3.5 text-slate-400" />
              <span className="hidden md:inline">New Arrival</span>
            </Link>
            <Link to="/stores" className="flex items-center gap-1.5 hover:text-white transition-colors">
              <Store className="w-3.5 h-3.5 text-slate-400" />
              <span>Store</span>
            </Link>
          </div>
        </div>
      </div>

      {/* ২. Main Navbar */}
      <div className="bg-[#0b132b] text-white py-1.5 px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex min-w-0 items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setIsOpen(!isOpen)}
              aria-label={isOpen ? "Close menu" : "Open menu"}
              aria-expanded={isOpen}
              className="lg:hidden text-white focus:outline-none"
            >
              {isOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
            <Link to="/" className="flex items-center gap-1 text-2xl font-black tracking-wider">
              <span className="text-white">Esy</span>
              <span className="text-emerald-500 bg-white px-1.5 rounded">Ecom</span>
            </Link>
          </div>

          <div className="flex-1 max-w-sm hidden md:block">
            <form onSubmit={handleSearch} className="relative flex items-center">
              <input
                type="text"
                placeholder="Enter Your Keyword..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                className="w-full h-8 bg-white text-slate-800 placeholder-slate-400 text-sm rounded-l-md pl-4 pr-10 focus:outline-none"
              />
              <button type="submit" className="h-8 bg-emerald-500 hover:bg-emerald-600 text-white px-5 rounded-r-md flex items-center justify-center transition-colors">
                <Search className="w-5 h-5" />
              </button>
            </form>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <Link to="/system-builder" className="hidden xl:flex items-center gap-1.5 bg-[#1e293b] hover:bg-[#334155] border border-slate-600 text-xs font-semibold px-3 py-1.5 rounded uppercase tracking-wide transition-colors">
              <Cpu className="w-4 h-4 text-emerald-400" />
              <span>System Builder</span>
            </Link>
            <button
              onClick={() => { if (!userInfo) { navigate("/login"); } else { navigate("/cart"); } }}
              className="relative p-1.5 hover:bg-white/10 rounded-full transition-colors" title="Cart">
              <ShoppingBag className="w-6 h-6 text-white" />
              <span className={`absolute top-0 right-0 bg-red-600 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold ${cartCount > 0 ? "" : "opacity-0"}`}>{cartCount}</span>
            </button>
            <button
              onClick={() => { if (!userInfo) { navigate("/login"); } else { navigate("/wishlist"); } }}
              className="relative hidden p-1.5 hover:bg-white/10 rounded-full transition-colors sm:flex" title="Wishlist">
              <Heart className="w-6 h-6 text-white" />
              <span className={`absolute top-0 right-0 bg-red-600 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold ${wishlistCount > 0 ? "" : "opacity-0"}`}>{wishlistCount}</span>
            </button>
            <Link to="/compare" className="relative p-1.5 hover:bg-white/10 rounded-full transition-colors hidden sm:block" title="Compare">
              <Repeat className="w-6 h-6 text-white" />
              <span className="absolute top-0 right-0 bg-red-600 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold">0</span>
            </Link>
            {userInfo ? (
              <div className="relative group">
                <button
                  type="button"
                  onClick={() => setAccountMenuOpen((open) => !open)}
                  className="relative p-1.5 hover:bg-white/10 rounded-full transition-colors flex items-center gap-2" title="Account">
                  {userInfo.avatar ? (
                    <img src={resolveImage(userInfo.avatar)} alt="Profile" className="w-6 h-6 rounded-full object-cover border border-white/20" />
                  ) : (
                    <UserCircle className="w-6 h-6 text-white" />
                  )}
                  <span className="hidden sm:inline text-xs font-medium text-white truncate">{userInfo?.name || userInfo?.email || "Account"}</span>
                  <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-emerald-500 border-2 border-[#0b132b]"></span>
                </button>
                {accountMenuOpen && (
                  <div className="absolute right-0 mt-2 w-48 bg-white border border-slate-200 rounded-xl shadow-lg py-2 text-slate-900 z-50">
                    <Link
                      to="/profile"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium hover:bg-emerald-50 hover:text-emerald-700 transition-colors"
                    >
                      <User2 className="w-4 h-4 text-emerald-600" />
                      My Profile
                    </Link>
                    <Link
                      to="/orders"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium hover:bg-emerald-50 hover:text-emerald-700 transition-colors"
                    >
                      <ShoppingBag className="w-4 h-4 text-emerald-600" />
                      My Orders
                    </Link>
                    {userInfo && userInfo.role !== "customer" && userInfo.role !== "user" && (
                      <Link
                        to="/admin"
                        onClick={() => setAccountMenuOpen(false)}
                        className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium hover:bg-emerald-50 hover:text-emerald-700 transition-colors"
                      >
                        <LayoutDashboard className="w-4 h-4 text-emerald-600" />
                        Admin Dashboard
                      </Link>
                    )}
                    <Link
                      to="/settings"
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium hover:bg-emerald-50 hover:text-emerald-700 transition-colors"
                    >
                      <span className="w-4 h-4 text-emerald-600">⚙</span>
                      Settings
                    </Link>
                    <div className="h-px bg-slate-100 my-1"></div>
                    <button
                      type="button"
                      onClick={() => {
                        logout();
                        setAccountMenuOpen(false);
                        navigate("/login");
                      }}
                      className="flex w-full items-center gap-2 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
                    >
                      <LogOut className="w-4 h-4 text-red-600" />
                      Logout
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <Link to="/login" className="relative p-1.5 hover:bg-white/10 rounded-full transition-colors" title="Account">
                <User className="w-6 h-6 text-white" />
              </Link>
            )}
          </div>
        </div>

        {/* Mobile search bar */}
        <div className="mt-1.5 block md:hidden">
          <form onSubmit={handleSearch} className="relative flex items-center">
            <input type="text" placeholder="Enter Your Keyword..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="w-full h-8 bg-white text-slate-800 placeholder-slate-400 text-sm rounded-l-md pl-3 pr-4 focus:outline-none" />
            <button type="submit" className="h-8 bg-emerald-500 text-white px-4 rounded-r-md flex items-center justify-center">
              <Search className="w-4 h-4" />
            </button>
          </form>
        </div>

        {/* Desktop nav row + mega menu panel */}
        <div className="mt-1.5 hidden lg:block group relative" onMouseEnter={clearClose} onMouseLeave={scheduleClose}>
          <div className="flex min-w-0 flex-nowrap items-center justify-between gap-0 overflow-x-auto whitespace-nowrap text-[11px] font-semibold [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
            <Link to="/" className="shrink-0 rounded px-0.5 py-0.5 text-slate-300 hover:text-white">Home</Link>
            {categories.map((cat, i) => {
              const active = activeIndex === i;
              return (
                <div key={i} className="relative shrink-0" onMouseEnter={() => openMenu(i)}>
                  <Link
                    to={`/category/${cat.slug}`}
                    className={`block whitespace-nowrap rounded px-0.5 py-0.5 text-[11px] font-semibold transition-colors ${active ? "bg-white/10 text-white" : "text-slate-300 hover:text-white"}`}
                  >
                    {cat.name}
                  </Link>
                </div>
              );
            })}
          </div>
          {activeIndex !== null && activeNode && hasDropdown && (
            <MegaMenu node={activeNode} topSlug={activeCat.slug} onClose={scheduleClose} />
          )}
        </div>
      </div>

      {/* Mobile dropdown menu */}
      {isOpen && (
        <div className="lg:hidden max-h-[calc(100dvh-8rem)] overflow-y-auto bg-[#0b132b] text-white border-t border-slate-800 px-4 py-3 space-y-3">
          <Link to="/system-builder" onClick={() => setIsOpen(false)} className="flex items-center gap-2 bg-[#1e293b] px-3 py-2 rounded text-sm font-semibold">
            <Cpu className="w-4 h-4 text-emerald-400" />
            <span>System Builder</span>
          </Link>
          <div className="flex flex-col space-y-2 pt-2 border-t border-slate-800 text-sm">
            <a href="tel:16810" onClick={() => setIsOpen(false)} className="py-1 hover:text-emerald-400">Customer Support · 16810</a>
            <Link to="/offers" onClick={() => setIsOpen(false)} className="py-1 hover:text-emerald-400">Offer</Link>
            <Link to="/new-arrival" onClick={() => setIsOpen(false)} className="py-1 hover:text-emerald-400">New Arrival</Link>
            <Link to="/stores" onClick={() => setIsOpen(false)} className="py-1 hover:text-emerald-400">Store</Link>
            <Link to="/compare" onClick={() => setIsOpen(false)} className="py-1 hover:text-emerald-400">Compare</Link>
          </div>
          <nav aria-label="Product categories" className="border-t border-slate-800 pt-3">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-400">Categories</p>
            <div className="grid grid-cols-2 gap-x-4 gap-y-1 sm:grid-cols-3">
              {categories.map((cat) => (
                <Link
                  key={cat.slug}
                  to={`/category/${cat.slug}`}
                  onClick={() => setIsOpen(false)}
                  className="min-h-11 py-3 text-sm text-slate-200 transition-colors hover:text-emerald-400"
                >
                  {cat.name}
                </Link>
              ))}
            </div>
          </nav>
        </div>
      )}
    </header>
  );
};

export default Navbar;

// ================= ADMIN DASHBOARD NAVBAR =================
const AdminNavbar = ({ userInfo, logout, navigate }) => {
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);

  const adminItems = [
    { key: "dashboard", label: "Dashboard", icon: LayoutDashboard, to: "/admin/dashboard" },
    { key: "orders", label: "Orders", icon: ShoppingBag, to: "/admin/orders" },
    { key: "inventory", label: "Inventory", icon: Truck, to: "/admin/inventory" },
    { key: "regions", label: "Regions", icon: Shield, to: "/admin/regions" },
    { key: "employees", label: "Employees", icon: Users, to: "/admin/employees" },
    { key: "customers", label: "Customers", icon: User2, to: "/admin/customers" },
    { key: "marketing", label: "Marketing", icon: Percent, to: "/admin/marketing" },
    { key: "finance", label: "Finance", icon: CreditCard, to: "/admin/finance" },
    { key: "directives", label: "Directives", icon: Bell, to: "/admin/directives" },
    { key: "suppliers", label: "Suppliers", icon: Truck, to: "/admin/suppliers" },
    { key: "purchase-requests", label: "Purchase Requests", icon: ShoppingBag, to: "/admin/purchase-requests" },
    { key: "purchase-orders", label: "Purchase Orders", icon: CreditCard, to: "/admin/purchase-orders" },
    { key: "grns", label: "Goods Receiving", icon: Package, to: "/admin/grns" },
    { key: "supplier-payments", label: "Supplier Payments", icon: Banknote, to: "/admin/supplier-payments" },
    { key: "couriers", label: "Courier Providers", icon: Truck, to: "/admin/couriers" },
    { key: "shipments", label: "Shipments", icon: Package, to: "/admin/shipments" },
    { key: "returns", label: "Returns", icon: RotateCcw, to: "/admin/returns" },
    { key: "warranty-claims", label: "Warranty Claims", icon: ShieldAlert, to: "/admin/warranty-claims" },
    { key: "settings", label: "Settings", icon: Settings, to: "/admin/settings" },
    { key: "companies", label: "Companies", icon: Building, to: "/admin/companies" },
    { key: "branches", label: "Branches", icon: Building2, to: "/admin/branches" },
    { key: "warehouses", label: "Warehouses", icon: Warehouse, to: "/admin/warehouses" },
    { key: "departments", label: "Departments", icon: List, to: "/admin/departments" },
    { key: "currencies", label: "Currencies", icon: Coins, to: "/admin/currencies" },
    { key: "taxes", label: "Taxes", icon: CreditCard, to: "/admin/taxes" },
    { key: "countries", label: "Countries", icon: Globe, to: "/admin/countries" },
    { key: "shipping-zones", label: "Shipping Zones", icon: Truck, to: "/admin/shipping-zones" },
  ];

  return (
    <header className="w-full shadow-md sticky top-0 z-50">
      <div className="bg-[#0b132b] border-b border-slate-800 text-slate-300 text-xs py-1 px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex flex-wrap justify-between items-center gap-y-2">
          <div className="flex items-center gap-4">
            <a href="tel:16810" className="flex items-center gap-2 hover:text-white transition-colors">
              <Phone className="w-3.5 h-3.5 text-emerald-400" />
              <span className="font-medium">16810</span>
            </a>
          </div>
          <div className="flex items-center gap-5 sm:gap-7">
            <Link to="/admin/dashboard" className="flex items-center gap-1.5 hover:text-white transition-colors font-bold text-sm">
              <LayoutDashboard className="w-3.5 h-3.5" />
              <span>Admin Dashboard</span>
            </Link>
          </div>
        </div>
      </div>

      <div className="bg-[#0b132b] text-white py-1.5 px-4 sm:px-8">
        <div className="max-w-7xl mx-auto flex items-center justify-between gap-2 sm:gap-4">
          <div className="flex items-center gap-3">
            <Link to="/" className="flex items-center gap-1 text-2xl font-black tracking-wider">
              <span className="text-white">Esy</span>
              <span className="text-emerald-500 bg-white px-1.5 rounded">Ecom</span>
            </Link>
            <span className="text-xs text-slate-400 ml-3 hidden sm:inline">ADMIN MODE</span>
          </div>
          <div className="flex-1 max-w-sm hidden md:block">
            <form className="relative flex items-center">
              <input
                type="text"
                placeholder="Search orders, customers, products..."
                className="w-full h-8 bg-white text-slate-800 placeholder-slate-400 text-sm rounded-l-md pl-4 pr-10 focus:outline-none"
              />
              <button type="submit" className="h-8 bg-emerald-500 hover:bg-emerald-600 text-white px-5 rounded-r-md flex items-center justify-center transition-colors">
                <Search className="w-5 h-5" />
              </button>
            </form>
          </div>
          <div className="flex items-center gap-2 sm:gap-3">
            <div className="relative group">
              <button
                type="button"
                onClick={() => setAccountMenuOpen((open) => !open)}
                className="relative p-1.5 hover:bg-white/10 rounded-full transition-colors flex items-center gap-2" title="Account">
                {userInfo.avatar ? (
                  <img src={userInfo.avatar} alt="Profile" className="w-6 h-6 rounded-full object-cover border border-white/20" />
                ) : (
                  <UserCircle className="w-6 h-6 text-white" />
                )}
                <span className="hidden sm:inline text-xs font-medium text-white truncate">{userInfo?.name || userInfo?.email || "Admin"}</span>
                <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-emerald-500 border-2 border-[#0b132b]"></span>
              </button>
              {accountMenuOpen && (
                <div className="absolute right-0 mt-2 w-48 bg-white border border-slate-200 rounded-xl shadow-lg py-2 text-slate-900 z-50">
                  {adminItems.map((item) => (
                    <Link
                      key={item.key}
                      to={item.to}
                      onClick={() => setAccountMenuOpen(false)}
                      className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium hover:bg-emerald-50 hover:text-emerald-700 transition-colors"
                    >
                      <item.icon className="w-4 h-4 text-emerald-600" />
                      {item.label}
                    </Link>
                  ))}
                  <div className="h-px bg-slate-100 my-1"></div>
                  <button
                    type="button"
                    onClick={() => { logout(); setAccountMenuOpen(false); navigate("/login"); }}
                    className="flex w-full items-center gap-2 px-4 py-2.5 text-sm font-medium text-red-600 hover:bg-red-50 transition-colors"
                  >
                    <LogOut className="w-4 h-4 text-red-600" />
                    Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
