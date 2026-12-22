import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import API from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useLiveStore } from "../context/LiveStoreContext";
import ProductImage from "../componant/product/ProductImage";
import { Heart, Trash2, RefreshCw, ShoppingBag } from "lucide-react";
import Toast from "../componant/product/Toast";

const resolveImage = (url) => {
  if (!url) return "/no-image.svg";
  if (/^https?:\/\//i.test(url)) return url;
  const base = import.meta.env.VITE_API_BASE_URL;
  const origin = base ? base.replace(/\/api\/v1.*$/, "") : "";
  return origin ? `${origin}${url}` : url;
};

const money = (n) => (n || 0).toLocaleString("en-US");

export default function WishlistPage() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const { wishlistCount, setWishlist } = useLiveStore();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);
  const [toggling, setToggling] = useState(new Set());

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const fetchWishlist = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await API.get("/wishlist");
      setItems(Array.isArray(res.data.data) ? res.data.data : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to load wishlist");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!userInfo) {
      navigate("/login");
      return;
    }
    fetchWishlist();
  }, [userInfo, navigate, fetchWishlist]);

  const toggleRemove = async (productId) => {
    setToggling((prev) => new Set([...prev, productId]));
    try {
      await setWishlist(Math.max(0, wishlistCount - 1), async () => {
        await API.post(`/wishlist/toggle/${productId}`, {});
      });
      setItems((prev) => prev.filter((p) => String(p._id) !== productId));
      showToast("Removed from wishlist");
    } catch (err) {
      showToast(err.response?.data?.message || err.message || "Failed to update wishlist", "error");
    } finally {
      setToggling((prev) => { const next = new Set(prev); next.delete(productId); return next; });
    }
  };

  const moveToCart = async (product) => {
    const productId = String(product._id);
    setToggling((prev) => new Set([...prev, productId]));

    try {
      await API.post("/cart", { product: product._id, qty: 1 });
      window.dispatchEvent(new Event("cart:updated"));
    } catch (err) {
      showToast(err.response?.data?.message || err.message || "Failed to add to cart", "error");
      setToggling((prev) => {
        const next = new Set(prev);
        next.delete(productId);
        return next;
      });
      return;
    }

    try {
      const response = await API.post(`/wishlist/toggle/${product._id}`, {});
      if (response.data?.data?.added !== false) {
        showToast("Added to cart, but could not remove it from wishlist", "error");
        return;
      }
      setItems((prev) => prev.filter((item) => String(item._id) !== productId));
      showToast("Added to cart");
    } catch (err) {
      const message = err.response?.data?.message || err.message;
      showToast(
        message
          ? `Added to cart, but could not remove it from wishlist: ${message}`
          : "Added to cart, but could not remove it from wishlist",
        "error"
      );
    } finally {
      setToggling((prev) => {
        const next = new Set(prev);
        next.delete(productId);
        return next;
      });
    }
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <RefreshCw className="w-8 h-8 text-emerald-600 animate-spin mb-3" />
        <p className="text-slate-600">Loading wishlist...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <Trash2 className="w-8 h-8 text-rose-500 mb-3" />
        <p className="text-slate-600">{error}</p>
        <button onClick={fetchWishlist} className="mt-4 bg-emerald-500 text-white px-5 py-2 rounded hover:bg-emerald-600">
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {toast && <Toast message={toast.msg} type={toast.type} />}
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-bold text-slate-900">Wishlist</h1>
          <p className="text-sm text-slate-500">{items.length} saved item{items.length !== 1 ? "s" : ""}</p>
        </div>

        {items.length === 0 ? (
          <div className="text-center py-20 bg-white rounded-2xl border border-slate-200">
            <Heart className="w-16 h-16 text-slate-300 mx-auto mb-4" />
            <h2 className="text-lg font-medium text-slate-900 mb-2">Your wishlist is empty</h2>
            <p className="text-slate-500 mb-6">Save products you love by tapping the heart on any product page.</p>
            <Link to="/" className="bg-emerald-500 text-white px-6 py-2.5 rounded-xl hover:bg-emerald-600 inline-block">
              Start shopping
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-4">
            {items.map((p) => {
              const img = p.images && p.images.length ? resolveImage(p.images[0]) : "/no-image.svg";
              return (
                <div key={p._id} className="bg-white border border-slate-200 rounded-xl p-3 flex flex-col h-full group hover:shadow-md transition">
                  <div className="relative aspect-[4/5] bg-slate-100 rounded-lg overflow-hidden mb-2 flex items-center justify-center">
                    <ProductImage
                      src={img}
                      alt={p.name}
                      categorySlug={p.category?.slug || ""}
                      categoryName={p.category?.name || ""}
                      width="100%"
                      height="100%"
                    />
                    <button
                      onClick={() => toggleRemove(p._id)}
                      disabled={toggling.has(p._id)}
                      className="absolute top-2 right-2 bg-white/90 backdrop-blur rounded-full p-1.5 text-red-600 hover:bg-red-50 hover:text-red-700 transition disabled:opacity-50"
                      title="Remove"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                    <button
                      onClick={() => moveToCart(p)}
                      disabled={toggling.has(p._id)}
                      className="absolute bottom-2 left-2 bg-emerald-500 rounded-full p-1.5 text-white hover:bg-emerald-600 transition disabled:opacity-50"
                      title="Move to cart"
                    >
                      <ShoppingBag className="w-4 h-4" />
                    </button>
                  </div>
                  <Link to={`/product/${p.slug}`} className="block">
                    <p className="text-sm font-semibold text-slate-800 line-clamp-2 leading-snug">{p.name}</p>
                    {p.productCode && (
                      <p className="text-xs text-slate-500 truncate">{p.productCode}</p>
                    )}
                  </Link>
                  <div className="mt-auto pt-2">
                    <p className="font-bold text-slate-900">Tk {money(p.finalPrice ?? p.price)}</p>
                    {p.discountPercent > 0 && (
                      <p className="text-xs text-purple-600 font-semibold">Save {p.discountPercent}%</p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
