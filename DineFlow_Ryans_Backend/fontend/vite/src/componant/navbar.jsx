import { useState, useEffect, useRef, useCallback } from "react";
import { Link, Navigate, useNavigate, useSearchParams, useLocation } from "react-router-dom";
import API, { fetchCategoryMenu, fetchCategoryRoots } from "../services/api";
import {
  Menu,
  X,
  Phone,
  Headphones,
  Tag,
  Sparkles,
  Store,
  Home as HomeIcon,
  ChevronDown,
  Search,
  Cpu,
  ShoppingBag,
  Heart,
  Repeat,
  User,
  UserCircle,
  Bell,
  LayoutDashboard,
  LogOut,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useLiveStore } from "../context/LiveStoreContext";
import MegaMenu from "./MegaMenu";
import AccountMenu from "./AccountMenu";
import { logoutFromNavbar } from "../utils/logout";

const fallbackCategories = [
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

const pcPartCategorySlugs = new Set([
  "processor",
  "motherboard",
  "graphics-card",
  "ram",
  "ssd",
  "power-supply",
  "casing",
]);

const isPcPartCategory = ({ name, slug }) =>
  pcPartCategorySlugs.has(slug) ||
  /^(processor|motherboard|graphics card|ram|ssd|power supply|casing)$/i.test(name);

const Navbar = () => {
  const [categories, setCategories] = useState(fallbackCategories);
  const [isOpen, setIsOpen] = useState(false);
  const [searchParams] = useSearchParams();
  const [searchTerm, setSearchTerm] = useState(searchParams.get("search") || "");
  const [menuNodes, setMenuNodes] = useState([]);
  const [activeIndex, setActiveIndex] = useState(null);
  const [accountMenuOpen, setAccountMenuOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifPulse, setNotifPulse] = useState(false);
  const [builderMenuOpen, setBuilderMenuOpen] = useState(false);
  const hoverTimer = useRef(null);
  const navigate = useNavigate();
  const location = useLocation();
  const { userInfo, logout } = useAuth();
  const { cartCount, wishlistCount, compareCount, setCompare } = useLiveStore();
  const pcPartCategories = categories.filter(isPcPartCategory);
  const sseRef = useRef(null);
  const pollRef = useRef(null);
  const desktopCategories = pcPartCategories.length > 1
    ? (() => {
        const visibleCategories = categories.filter((category) => !isPcPartCategory(category));
        const desktopIndex = visibleCategories.findIndex((category) =>
          category.slug === "desktop" || category.name.toLowerCase() === "desktop"
        );
        visibleCategories.splice(desktopIndex >= 0 ? desktopIndex + 1 : visibleCategories.length, 0, {
          name: "PC Parts",
          slug: "pc-parts",
          isPcParts: true,
          children: pcPartCategories,
          defaultSlug: visibleCategories[desktopIndex]?.slug || pcPartCategories[0].slug,
        });
        return visibleCategories;
      })()
    : categories;

  const resolveImage = (url) => {
    if (typeof url !== "string" || !url) return null;
    if (/^https?:\/\//i.test(url)) return url;
    const base = import.meta.env.VITE_API_BASE_URL;
    const origin = base ? base.replace(/\/api\/v1.*$/, "") : "";
    return origin ? `${origin}${url}` : null;
  };

  useEffect(() => {
    if (!userInfo) return;
    const refreshCartCount = () => API.get("/cart")
      .then((r) => { /* counts come from LiveStoreContext via SSE/broadcast */ })
      .catch(() => {});
    refreshCartCount();
    window.addEventListener("cart:updated", refreshCartCount);
    return () => window.removeEventListener("cart:updated", refreshCartCount);
  }, [userInfo]);

  /* ──────────────── SSE real-time notifications (customer) ──────────────── */
  useEffect(() => {
    if (!userInfo) return;
    const token = userInfo.token || "";
    const baseUrl = import.meta.env.VITE_API_BASE_URL || "";
    const wsBase = baseUrl.replace(/\/api\/v1.*$/, "");
    const sseUrl = `${wsBase}/api/v1/notifications/stream?token=${encodeURIComponent(token)}`;

    let eventSource;
    let polling = false;

    const startSSE = () => {
      eventSource = new EventSource(sseUrl);
      eventSource.onopen = () => {
        polling = false;
        if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
      };
      eventSource.onmessage = (ev) => {
        try {
          const data = JSON.parse(ev.data);
          if (data.event === "connected") return;
          if (data.type === "notification") {
            setUnreadCount((c) => c + 1);
            setNotifPulse(true);
            setTimeout(() => setNotifPulse(false), 400);
          }
        } catch { /* ignore */ }
      };
      eventSource.onerror = () => {
        eventSource.close();
        eventSource = null;
        if (!polling) startPolling();
      };
      sseRef.current = eventSource;
    };

    const startPolling = () => {
      polling = true;
      pollRef.current = setInterval(async () => {
        try {
          const res = await API.get("/notifications?limit=5");
          const arr = Array.isArray(res.data?.data?.items) ? res.data.data.items : [];
          setUnreadCount(arr.filter((n) => !n.isRead).length);
        } catch { /* ignore */ }
      }, 30000);
    };

    const stopPolling = () => {
      polling = false;
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    };

    startSSE();

    // Polling only while logged in, at most once per 30s, and never while the tab is hidden.
    const onVisibility = () => {
      if (document.visibilityState === "visible") startPolling();
      else stopPolling();
    };
    const onOnline = () => startPolling();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);

    return () => {
      stopPolling();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
      if (eventSource) eventSource.close();
      sseRef.current = null;
    };
  }, [userInfo]);

  /* Clean up SSE on logout */
  useEffect(() => {
    const handleLogout = () => {
      if (sseRef.current) { sseRef.current.close(); sseRef.current = null; }
      if (pollRef.current) { clearInterval(pollRef.current); pollRef.current = null; }
    };
    window.addEventListener("auth:logout", handleLogout);
    return () => window.removeEventListener("auth:logout", handleLogout);
  }, []);

  const handleSearch = (e) => {
    e.preventDefault();
    if (searchTerm.trim()) {
      navigate(`/?search=${encodeURIComponent(searchTerm.trim())}`);
    } else {
      navigate(`/`);
    }
  };

  // Use database roots so categories added by staff appear in both nav menus.
  // Fetched once per page load (module-level cache in api.js), never in a loop.
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const data = await fetchCategoryMenu();
        if (!active) return;
        setMenuNodes(data);
        if (data.length) {
          setCategories(data.map(({ name, slug }) => ({ name, slug })));
        } else {
          const roots = await fetchCategoryRoots();
          if (active && roots.length) setCategories(roots);
        }
      } catch (error) {
        console.error("Could not load navigation categories:", error);
        if (!active) return;
        setMenuNodes([]);
        try {
          const roots = await fetchCategoryRoots();
          if (active && roots.length) setCategories(roots);
        } catch (fallbackError) {
          console.error("Could not load fallback navigation categories:", fallbackError);
        }
      }
    };
    load();
    return () => { active = false; };
  }, []);

  // Close panel on route change and Escape.
  useEffect(() => {
    setActiveIndex(null);
  }, [location.pathname]);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") {
        setActiveIndex(null);
        setBuilderMenuOpen(false);
      }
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

  const activeCat = activeIndex !== null ? desktopCategories[activeIndex] : null;
  const activeNode = activeCat?.isPcParts
    ? {
        name: activeCat.name,
        slug: activeCat.slug,
        children: activeCat.children.map((category) =>
          menuNodes.find((node) => node.slug === category.slug) || category
        ),
      }
    : activeCat ? menuNodes.find((node) => node.slug === activeCat.slug) || findNode(activeCat.name) : null;
  const hasDropdown = activeNode ? !!(activeNode.children?.length || activeNode.brands?.length) : false;

  return (
    <header className="w-full shadow-md sticky top-0 z-50">
      {/* ১. Top Header Bar */}
      <div className="bg-[#0b132b] border-b border-slate-800 text-slate-300 text-xs py-0.5 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto flex flex-wrap justify-between items-center gap-y-2">
          <div className="flex items-center">
            <a href="tel:123456" className="flex items-center gap-2 hover:text-white transition-colors">
              <Phone className="w-3.5 h-3.5 text-emerald-400" />
              <span className="font-medium">123456</span>
            </a>
          </div>
          <div className="flex items-center gap-5 sm:gap-7">
            <a href="tel:123456" className="flex items-center gap-1.5 hover:text-white transition-colors">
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
      <div className="bg-[#0b132b] text-white py-1 px-4 sm:px-6">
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
              <span className="text-white">ECOM</span>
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
            <div className="relative hidden xl:block">
              <button
                type="button"
                onClick={() => setBuilderMenuOpen((open) => !open)}
                aria-haspopup="true"
                aria-expanded={builderMenuOpen}
                className="flex items-center gap-1.5 rounded border border-emerald-500 bg-emerald-600 px-3 py-1.5 text-xs font-bold uppercase tracking-wide text-white transition-colors hover:bg-emerald-700"
              >
                <Cpu className="h-4 w-4" />
                <span>System Builder</span>
                <ChevronDown className={`h-3.5 w-3.5 transition-transform ${builderMenuOpen ? "rotate-180" : ""}`} />
              </button>
              {builderMenuOpen && (
                <div className="absolute right-0 top-full z-[60] mt-1 min-w-44 overflow-hidden rounded-lg border border-slate-200 bg-white py-1 text-slate-800 shadow-xl">
                  <Link to="/system-builder/pc" onClick={() => setBuilderMenuOpen(false)} className="block px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 hover:text-emerald-700">
                    PC Builder
                  </Link>
                  <Link to="/system-builder/cc" onClick={() => setBuilderMenuOpen(false)} className="block px-4 py-2.5 text-sm font-semibold hover:bg-slate-50 hover:text-emerald-700">
                    CC Builder
                  </Link>
                </div>
              )}
            </div>
            <button
              onClick={() => { if (!userInfo) { navigate("/login"); } else { navigate("/cart"); } }}
              className="relative p-1.5 hover:bg-white/10 rounded-full transition-colors" title="Cart">
              <ShoppingBag className="w-6 h-6 text-white" />
              <span className={`absolute top-0 right-0 bg-red-600 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold ${cartCount > 0 ? "" : "opacity-0"}`}>{cartCount}</span>
            </button>
            <button
              onClick={() => { if (!userInfo) { navigate("/login"); } else { navigate("/wishlist"); } }}
              className="relative p-1.5 hover:bg-white/10 rounded-full transition-colors" title="Wishlist">
              <Heart className="w-6 h-6 text-white" />
              <span className={`absolute top-0 right-0 bg-red-600 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold ${wishlistCount > 0 ? "" : "opacity-0"}`}>{wishlistCount}</span>
            </button>
            <Link to="/compare" className="relative p-1.5 hover:bg-white/10 rounded-full transition-colors hidden sm:block" title="Compare">
              <Repeat className="w-6 h-6 text-white" />
              <span className={`absolute top-0 right-0 bg-red-600 text-white text-[10px] w-4 h-4 rounded-full flex items-center justify-center font-bold ${compareCount > 0 ? "" : "opacity-0"}`}>{compareCount}</span>
            </Link>
            {userInfo && userInfo.role !== "customer" && userInfo.role !== "user" && (
              <Link
                to="/staff/dashboard"
                className="relative p-1.5 hover:bg-white/10 rounded-full transition-colors flex items-center gap-1 text-xs sm:text-sm" title="Staff Dashboard">
                <LayoutDashboard className="w-5 h-5" />
                <span className="hidden sm:inline">My Dashboard</span>
              </Link>
            )}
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
                  <AccountMenu
                    userInfo={userInfo}
                    onClose={() => setAccountMenuOpen(false)}
                    onLogout={() => logoutFromNavbar({
                      logout,
                      closeMenu: () => setAccountMenuOpen(false),
                      navigate,
                    })}
                  />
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
        <div className="mt-1 block md:hidden">
          <form onSubmit={handleSearch} className="relative flex items-center">
            <input type="text" placeholder="Enter Your Keyword..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="w-full h-8 bg-white text-slate-800 placeholder-slate-400 text-sm rounded-l-md pl-3 pr-4 focus:outline-none" />
            <button type="submit" className="h-8 bg-emerald-500 text-white px-4 rounded-r-md flex items-center justify-center">
              <Search className="w-4 h-4" />
            </button>
          </form>
        </div>

        {/* Desktop nav row + mega menu panel */}
        <div className="mt-1 hidden lg:block group relative" onMouseEnter={clearClose} onMouseLeave={scheduleClose}>
          <nav aria-label="Product categories" className="flex min-w-0 flex-nowrap items-center justify-between gap-0 overflow-x-auto whitespace-nowrap scrollbar-hide text-xs font-bold">
            <Link to="/" aria-label="Home" title="Home" className="shrink-0 rounded px-0.5 py-0.5 text-slate-300 hover:text-white">
              <HomeIcon className="h-4 w-4" />
            </Link>
            {desktopCategories.map((cat, i) => {
              const active = activeIndex === i;
              return (
                <div key={cat.slug} className="relative shrink-0" onMouseEnter={() => openMenu(i)}>
                  {cat.isPcParts ? (
                    <button
                      type="button"
                      aria-haspopup="true"
                      aria-expanded={active}
                      onClick={() => setActiveIndex(i)}
                      className={`block whitespace-nowrap rounded px-0.5 py-0.5 text-xs font-bold transition-colors ${active ? "bg-white/10 text-white" : "text-slate-300 hover:text-white"}`}
                    >
                      {cat.name}
                    </button>
                  ) : (
                    <Link
                      to={`/category/${cat.slug}`}
                      className={`block whitespace-nowrap rounded px-0.5 py-0.5 text-xs font-bold transition-colors ${active ? "bg-white/10 text-white" : "text-slate-300 hover:text-white"}`}
                    >
                      {cat.name}
                    </Link>
                  )}
                </div>
              );
            })}
          </nav>
          {activeIndex !== null && activeNode && hasDropdown && (
            <MegaMenu node={activeNode} topSlug={activeCat.isPcParts ? activeCat.defaultSlug : activeCat.slug} onClose={scheduleClose} />
          )}
        </div>
      </div>

      {/* Mobile dropdown menu */}
      {isOpen && (
        <div className="lg:hidden max-h-[calc(100dvh-8rem)] overflow-y-auto bg-[#0b132b] text-white border-t border-slate-800 px-4 py-3 space-y-3">
          <div className="rounded border border-slate-700 bg-[#1e293b] px-3 py-2">
            <p className="mb-2 flex items-center gap-2 text-sm font-semibold">
              <Cpu className="h-4 w-4 text-emerald-400" />
              System Builder
            </p>
            <div className="grid grid-cols-2 gap-2">
              <Link to="/system-builder/pc" onClick={() => setIsOpen(false)} className="rounded bg-slate-700/70 px-2 py-2 text-center text-xs font-semibold hover:bg-emerald-700">
                PC Builder
              </Link>
              <Link to="/system-builder/cc" onClick={() => setIsOpen(false)} className="rounded bg-slate-700/70 px-2 py-2 text-center text-xs font-semibold hover:bg-emerald-700">
                CC Builder
              </Link>
            </div>
          </div>
          <div className="flex flex-col space-y-2 pt-2 border-t border-slate-800 text-sm">
            <a href="tel:123456" onClick={() => setIsOpen(false)} className="py-1 hover:text-emerald-400">Customer Support · 123456</a>
            <Link to="/offers" onClick={() => setIsOpen(false)} className="py-1 hover:text-emerald-400">Offer</Link>
            <Link to="/new-arrival" onClick={() => setIsOpen(false)} className="py-1 hover:text-emerald-400">New Arrival</Link>
            <Link to="/stores" onClick={() => setIsOpen(false)} className="py-1 hover:text-emerald-400">Store</Link>
            <Link to="/compare" onClick={() => setIsOpen(false)} className="py-1 hover:text-emerald-400">Compare</Link>
            {userInfo && userInfo.role !== "customer" && userInfo.role !== "user" && (
              <div className="flex items-center gap-2 pt-2 border-t border-slate-800">
                <Link
                  to="/staff/dashboard"
                  onClick={() => setIsOpen(false)}
                  className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-emerald-50/50 text-sm text-emerald-600 hover:text-emerald-700 flex-1"
                >
                  <LayoutDashboard className="w-4 h-4" />
                  <span className="font-medium">My Dashboard</span>
                </Link>
              </div>
            )}
            <div className="flex items-center gap-2 pt-2 border-t border-slate-800">
              <button
                onClick={() => { setIsOpen(false); navigate("/wishlist"); }}
                className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-emerald-50/50 text-sm text-slate-200 hover:text-white"
              >
                <Heart className={`w-4 h-4 ${notifPulse ? "text-emerald-400 animate-pulse" : "text-slate-400"}`} />
                <span className="font-medium">{wishlistCount > 0 ? `Wishlist (${wishlistCount})` : "Wishlist"}</span>
                {wishlistCount > 0 && <span className="ml-1 h-2 w-2 rounded-full bg-red-600 text-[10px]" /> }
              </button>
              <button
                className="flex items-center gap-2 px-3 py-2 rounded-lg hover:bg-slate-700 text-sm text-slate-200 hover:text-white ml-auto"
              >
                <Bell className={`w-4 h-4 ${notifPulse ? "animate-pulse" : ""}`} />
                <span className="font-medium">Notifications</span>
                {unreadCount > 0 && <span className="ml-1 h-2 w-2 rounded-full bg-emerald-500 text-[10px]" /> }
              </button>
            </div>
            {userInfo && (
              <div className="flex items-center gap-2 pt-2 border-t border-slate-800">
                <button
                  onClick={() => {
                    setIsOpen(false);
                    logoutFromNavbar({ logout, closeMenu: () => setIsOpen(false), navigate });
                  }}
                  className="flex items-center gap-2 w-full px-3 py-2 rounded-lg text-sm font-medium text-red-600 hover:bg-red-50/10 hover:text-red-500 transition-colors"
                >
                  <LogOut className="w-4 h-4" />
                  <span className="font-medium">Logout</span>
                </button>
              </div>
            )}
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
