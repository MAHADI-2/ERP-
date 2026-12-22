import { createContext, useContext, useCallback, useEffect, useState } from "react";
import API from "../services/api";
import { useAuth } from "./AuthContext";

const LiveStoreContext = createContext(null);

/**
 * Shared global store for cart, wishlist and compare counters.
 * Single source of truth used by navbar, product pages, cart page, wishlist page.
 * Updates are optimistic with rollback on API failure.
 * Cross-tab sync via BroadcastChannel + storage event.
 */
export function LiveStoreProvider({ children }) {
  const { userInfo } = useAuth();
  const [cartCount, setCartCount] = useState(0);
  const [wishlistCount, setWishlistCount] = useState(0);
  const [compareCount, setCompareCount] = useState(0);
  const [hydrated, setHydrated] = useState(false);

  const broadcast = useCallback((type, payload) => {
    try {
      const bc = new BroadcastChannel("ecom-live-store");
      bc.postMessage({ type, payload, ts: Date.now() });
      bc.close();
    } catch { /* BroadcastChannel not supported */ }
    window.dispatchEvent(new StorageEvent("storage", { key: "ecom-live-store", newValue: JSON.stringify({ type, payload }) }));
  }, []);

  useEffect(() => {
    const onBroadcast = (ev) => {
      try {
        let data;
        if (ev instanceof BroadcastChannelEvent || (ev.data && ev.data.type)) {
          data = ev.data;
        } else if (ev.key === "ecom-live-store" && ev.newValue) {
          data = JSON.parse(ev.newValue);
        } else return;
        if (!data || data.type === "init") return;
        if (data.type === "cart") setCartCount(data.payload.count ?? 0);
        if (data.type === "wishlist") setWishlistCount(data.payload.count ?? 0);
        if (data.type === "compare") setCompareCount(data.payload.count ?? 0);
      } catch { /* ignore */ }
    };
    const bc = new BroadcastChannel("ecom-live-store");
    bc.onmessage = onBroadcast;
    window.addEventListener("storage", onBroadcast);
    return () => { bc.close(); window.removeEventListener("storage", onBroadcast); };
  }, []);

  const init = useCallback(async () => {
    // Never call cart/wishlist APIs when there is no valid session.
    if (!userInfo?.token) {
      setHydrated(true);
      return;
    }
    if (!navigator.cookieEnabled && typeof document === "undefined") return;
    try {
      const [cartRes, wishRes] = await Promise.allSettled([
        API.get("/cart"),
        API.get("/wishlist"),
      ]);
      if (cartRes.status === "fulfilled") {
        setCartCount(cartRes.value.data?.data?.itemCount || 0);
        broadcast("cart", { count: cartRes.value.data?.data?.itemCount || 0 });
      }
      if (wishRes.status === "fulfilled") {
        const w = wishRes.value.data?.data;
        const wc = Array.isArray(w) ? w.length : (w && w.itemCount) || 0;
        setWishlistCount(wc);
        broadcast("wishlist", { count: wc });
      }
      setCompareCount((list => list ? list.length : 0)(() => {
        try { return JSON.parse(localStorage.getItem("compareList") || "[]"); } catch { return []; } }));
    } catch { /* ignore init errors */ }
    setHydrated(true);
  }, [userInfo, broadcast]);

  useEffect(() => {
    init();
  }, [init]);

  const setCart = useCallback(async (optimisticCount, apiCall) => {
    const prev = cartCount;
    setCartCount(optimisticCount);
    broadcast("cart", { count: optimisticCount });
    try { await apiCall(); } catch {
      setCartCount(prev);
      broadcast("cart", { count: prev });
      throw new Error("cart update failed");
    }
  }, [cartCount, broadcast]);

  const setWishlist = useCallback(async (optimisticCount, apiCall) => {
    const prev = wishlistCount;
    setWishlistCount(optimisticCount);
    broadcast("wishlist", { count: optimisticCount });
    try { await apiCall(); } catch {
      setWishlistCount(prev);
      broadcast("wishlist", { count: prev });
      throw new Error("wishlist update failed");
    }
  }, [wishlistCount, broadcast]);

  const setCompare = useCallback((ids) => {
    const count = ids.length;
    setCompareCount(count);
    broadcast("compare", { count });
    try { localStorage.setItem("compareList", JSON.stringify(ids)); } catch { /* ignore */ }
  }, []);

  const value = {
    cartCount,
    wishlistCount,
    compareCount,
    hydrated,
    setCart,
    setWishlist,
    setCompare,
    broadcast,
  };
  return <LiveStoreContext.Provider value={value}>{children}</LiveStoreContext.Provider>;
}

export const useLiveStore = () => {
  const ctx = useContext(LiveStoreContext);
  if (!ctx) throw new Error("useLiveStore must be used within LiveStoreProvider");
  return ctx;
};

export default LiveStoreContext;
