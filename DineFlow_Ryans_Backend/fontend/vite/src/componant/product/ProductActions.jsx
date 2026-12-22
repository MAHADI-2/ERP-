import { useCallback, useEffect, useState } from "react";
import { Eye, GitCompare, Heart, ShoppingBag } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { useLiveStore } from "../../context/LiveStoreContext";
import Toast from "./Toast";
import ProductQuickView from "./ProductQuickView";

const MAX_COMPARE = 4;

function ActionButton({ label, onClick, pressed, children }) {
  return (
    <span className="relative">
      <button
        type="button"
        onClick={onClick}
        className={`peer cursor-pointer rounded-full border border-gray-200 bg-white/90 p-2 text-gray-700 shadow transition-colors hover:bg-black hover:text-white ${
          pressed ? "bg-black text-white" : ""
        }`}
        aria-label={label}
        aria-pressed={pressed}
      >
        {children}
      </button>
      <span className="pointer-events-none invisible absolute right-full top-1/2 z-30 mr-2 -translate-y-1/2 whitespace-nowrap rounded bg-black px-2 py-1 text-xs text-white opacity-0 shadow transition-all duration-200 peer-hover:visible peer-hover:opacity-100 peer-focus-visible:visible peer-focus-visible:opacity-100">
        {label}
      </span>
    </span>
  );
}

export default function ProductActions({ productId }) {
  const { userInfo } = useAuth();
  const { cartCount, setCart, wishlistCount, setWishlist, setCompare } = useLiveStore();
  const [isCompared, setIsCompared] = useState(() => {
    try {
      const list = JSON.parse(localStorage.getItem("compareList") || "[]");
      return Array.isArray(list) && list.includes(productId);
    } catch (error) {
      console.error("Failed to read compare list:", error);
      return false;
    }
  });
  const [isWishlisted, setIsWishlisted] = useState(false);
  const [notice, setNotice] = useState(null);
  const [quickViewOpen, setQuickViewOpen] = useState(false);
  const closeQuickView = useCallback(() => setQuickViewOpen(false), []);

  useEffect(() => {
    if (!notice) return undefined;
    const timeoutId = setTimeout(() => setNotice(null), 3000);
    return () => clearTimeout(timeoutId);
  }, [notice]);

  const stopLinkNavigation = (event) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const handleCompare = (event) => {
    stopLinkNavigation(event);
    let list;
    try {
      list = JSON.parse(localStorage.getItem("compareList") || "[]");
      if (!Array.isArray(list)) throw new Error("Compare list must be an array");
    } catch (error) {
      console.error("Failed to read compare list:", error);
      setNotice({ message: "Could not read the compare list", type: "error" });
      return;
    }

    const next = list.includes(productId)
      ? list.filter((id) => id !== productId)
      : list.length < MAX_COMPARE
        ? [...list, productId]
        : null;

    if (!next) {
      setNotice({ message: `Compare list is full (max ${MAX_COMPARE} items)`, type: "error" });
      return;
    }

    try {
      localStorage.setItem("compareList", JSON.stringify(next));
      setIsCompared(next.includes(productId));
      setCompare(next);
      setNotice({ message: next.includes(productId) ? "Added to compare" : "Removed from compare" });
    } catch (error) {
      console.error("Failed to update compare list:", error);
      setNotice({ message: "Could not update the compare list", type: "error" });
    }
  };

  const handleWishlist = async (event) => {
    stopLinkNavigation(event);
    if (!userInfo?.token) {
      setNotice({ message: "Please login first", type: "error" });
      return;
    }

    try {
      const nextAdded = !isWishlisted;
      const nextCount = wishlistCount + (nextAdded ? 1 : -1);
      await setWishlist(nextCount, async () => {
        const response = await API.post(`/wishlist/toggle/${productId}`, {});
        const added = response.data?.data?.added ?? nextAdded;
        setIsWishlisted(added);
      });
      setIsWishlisted(nextAdded);
      setNotice({ message: added ? "Added to wishlist" : "Removed from wishlist" });
    } catch (error) {
      console.error("Failed to update wishlist:", error);
      setNotice({
        message: error.response?.data?.message || error.message || "Failed to update wishlist",
        type: "error",
      });
    }
  };

  const handleAddToCart = async (event) => {
    stopLinkNavigation(event);
    if (!userInfo?.token) {
      setNotice({ message: "Please login first", type: "error" });
      return;
    }

    try {
      const nextCount = cartCount + 1;
      await setCart(nextCount, async () => {
        await API.post("/cart", { product: productId, qty: 1 });
      });
      setNotice({ message: "Added to cart" });
    } catch (error) {
      console.error("Failed to add product to cart:", error);
      setNotice({
        message: error.response?.data?.message || error.message || "Failed to add to cart",
        type: "error",
      });
    }
  };

  const openQuickView = (event) => {
    stopLinkNavigation(event);
    setQuickViewOpen(true);
  };

  return (
    <>
      <div
        className="pointer-events-none absolute right-2 top-2 z-10 flex flex-col gap-1.5 opacity-0 transition-all duration-300 group-hover:pointer-events-auto group-hover:opacity-100 group-focus-within:pointer-events-auto group-focus-within:opacity-100"
      >
        <ActionButton label="Add to Cart" onClick={handleAddToCart}>
          <ShoppingBag size={16} />
        </ActionButton>
        <ActionButton
          label={isCompared ? "Remove from Compare" : "Add to Compare"}
          onClick={handleCompare}
          pressed={isCompared}
        >
          <GitCompare size={16} />
        </ActionButton>
        <ActionButton
          label={isWishlisted ? "Remove from Wishlist" : "Add to Wishlist"}
          onClick={handleWishlist}
          pressed={isWishlisted}
        >
          <Heart size={16} fill={isWishlisted ? "currentColor" : "none"} />
        </ActionButton>
        <ActionButton label="Quick View" onClick={openQuickView}>
          <Eye size={16} />
        </ActionButton>
      </div>
      <Toast message={notice?.message} type={notice?.type} />
      {quickViewOpen && (
        <ProductQuickView productId={productId} onClose={closeQuickView} />
      )}
    </>
  );
}
