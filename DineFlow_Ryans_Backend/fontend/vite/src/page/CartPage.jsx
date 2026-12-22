import { useState, useEffect, useCallback } from "react";
import { Link, useNavigate } from "react-router-dom";
import API from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useLiveStore } from "../context/LiveStoreContext";
import ProductImage from "../componant/product/ProductImage";
import { ShoppingBag, Trash2, Minus, Plus, RefreshCw, AlertTriangle } from "lucide-react";
import Toast from "../componant/product/Toast";

const resolveImage = (url) => {
  if (!url) return "/no-image.svg";
  if (/^https?:\/\//i.test(url)) return url;
  const base = import.meta.env.VITE_API_BASE_URL;
  const origin = base ? base.replace(/\/api\/v1.*$/, "") : "";
  return origin ? `${origin}${url}` : url;
};

const money = (n) => (n || 0).toLocaleString("en-US");

const getCartId = () => {
  let cartId = localStorage.getItem("guest_cart_id");
  if (!cartId) {
    cartId = `guest_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    localStorage.setItem("guest_cart_id", cartId);
  }
  return cartId;
};

export default function CartPage() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const { cartCount, setCart } = useLiveStore();
  const [items, setItems] = useState([]);
  const [subtotal, setSubtotal] = useState(0);
  const [itemCount, setItemCount] = useState(0);
  const [shippingFee, setShippingFee] = useState(0);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [toast, setToast] = useState(null);
  const [updating, setUpdating] = useState({});

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), 4000);
  };

  const cartId = userInfo ? undefined : getCartId();
  const userId = userInfo ? userInfo._id : undefined;

  const fetchCart = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const res = await API.get("/cart", { params: { ...(cartId ? { cartId } : undefined) } });
      const data = res.data.data || {};
      setItems(data.items || []);
      setSubtotal(data.subtotal || 0);
      setItemCount(data.itemCount || 0);
      setShippingFee(data.shippingFee || 0);
      setTotal(data.total || 0);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to load cart");
    } finally {
      setLoading(false);
    }
  }, [userInfo, cartId]);

  useEffect(() => {
    if (!userInfo && !cartId) return;
    fetchCart();
  }, [userInfo, cartId, fetchCart]);

  const changeQty = async (productId, delta, productVariant) => {
    const item = items.find((i) => String(i.product) === productId);
    if (!item) return;
    const next = Math.max(1, item.qty + delta);
    setUpdating((prev) => ({ ...prev, [productId]: true }));
    try {
      await setCart(itemCount, async () => {
        await API.put(`/cart/${productId}`, { qty: next, productVariant, cartId });
      });
      await fetchCart();
      showToast("Cart updated");
    } catch (err) {
      showToast(err.response?.data?.message || err.message || "Failed to update quantity", "error");
    } finally {
      setUpdating((prev) => { const { [productId]: _, ...rest } = prev; return rest; });
    }
  };

  const removeItem = async (productId, productVariant) => {
    setUpdating((prev) => ({ ...prev, [productId]: true }));
    try {
      await setCart(Math.max(0, itemCount - 1), async () => {
        await API.delete(`/cart/${productId}`, { data: { productVariant, cartId } });
      });
      await fetchCart();
      showToast("Removed from cart");
    } catch (err) {
      showToast(err.response?.data?.message || err.message || "Failed to remove item", "error");
    } finally {
      setUpdating((prev) => { const { [productId]: _, ...rest } = prev; return rest; });
    }
  };

  const clearCart = async () => {
    if (!window.confirm("Clear your entire cart?")) return;
    try {
      await API.delete("/cart", { data: { cartId } });
      setItems([]);
      setSubtotal(0);
      setItemCount(0);
      setShippingFee(0);
      setTotal(0);
      showToast("Cart cleared");
    } catch (err) {
      showToast(err.response?.data?.message || err.message || "Failed to clear cart", "error");
    }
  };

  const proceedCheckout = () => {
    if (!items.length) { showToast("Your cart is empty", "info"); return; }
    navigate("/checkout");
  };

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <RefreshCw className="w-8 h-8 text-emerald-600 animate-spin mb-3" />
        <p className="text-slate-600">Loading cart...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <AlertTriangle className="w-8 h-8 text-rose-500 mb-3" />
        <p className="text-slate-600">{error}</p>
        <button onClick={fetchCart} className="mt-4 bg-emerald-500 text-white px-5 py-2 rounded hover:bg-emerald-600">
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {toast && <Toast message={toast.msg} type={toast.type} />}
        <div className="flex flex-col lg:flex-row gap-8">
          <div className="lg:w-3/4">
            <h1 className="text-2xl font-bold text-slate-900 mb-6">Shopping Cart</h1>
            {items.length === 0 ? (
              <div className="text-center py-20 bg-white rounded-2xl border border-slate-200">
                <ShoppingBag className="w-16 h-16 text-slate-300 mx-auto mb-4" />
                <h2 className="text-lg font-medium text-slate-900 mb-2">Your cart is empty</h2>
                <p className="text-slate-500 mb-6">Add products to your cart and they will appear here.</p>
                <Link to="/" className="bg-emerald-500 text-white px-6 py-2.5 rounded-xl hover:bg-emerald-600">
                  Start shopping
                </Link>
              </div>
            ) : (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
                <table className="w-full text-left">
                  <thead>
                    <tr className="border-b border-slate-200 bg-slate-50">
                      <th className="px-6 py-3 text-sm font-semibold text-slate-500">Product</th>
                      <th className="px-6 py-3 text-sm font-semibold text-slate-500">Model</th>
                      <th className="px-6 py-3 text-sm font-semibold text-slate-500 text-right">Price</th>
                      <th className="px-6 py-3 text-sm font-semibold text-slate-500 text-center">Qty</th>
                      <th className="px-6 py-3 text-sm font-semibold text-slate-500 text-right">Total</th>
                      <th className="px-6 py-3 text-sm font-semibold text-slate-500 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {items.map((item) => (
                      <tr key={`${item.product}-${item.productVariant || ""}`} className="group">
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-4">
                            <ProductImage
                              src={resolveImage(item.image)}
                              alt={item.name}
                              categorySlug={item.categorySlug || ""}
                              categoryName={item.categoryName || ""}
                              width="96"
                              height="120"
                            />
                            <div>
                              <p className="font-medium text-slate-900">{item.name}</p>
                              {item.outOfStock && <p className="text-xs text-red-600 font-medium">Out of stock</p>}
                            </div>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-sm text-slate-600">{item.model || "—"}</td>
                        <td className="px-6 py-4 text-sm font-medium text-slate-900 text-right">Tk {money(item.price)}</td>
                        <td className="px-6 py-4 text-center">
                          <div className="inline-flex items-center gap-2">
                            <button
                              onClick={() => changeQty(item.product, -1, item.productVariant)}
                              disabled={updating[item.product] || item.qty <= 1 || item.outOfStock}
                              className="w-8 h-8 rounded border border-slate-300 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-50 transition"
                            >
                              <Minus className="w-4 h-4" />
                            </button>
                            <span className="w-8 text-center text-sm font-medium text-slate-900">{item.qty}</span>
                            <button
                              onClick={() => changeQty(item.product, 1, item.productVariant)}
                              disabled={updating[item.product] || item.qty >= (item.stock || 1) || item.outOfStock}
                              className="w-8 h-8 rounded border border-slate-300 flex items-center justify-center text-slate-600 hover:bg-slate-50 disabled:opacity-50 transition"
                            >
                              <Plus className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-sm font-medium text-slate-900 text-right">Tk {money(item.lineTotal)}</td>
                        <td className="px-6 py-4 text-center">
                          <button
                            onClick={() => removeItem(item.product, item.productVariant)}
                            disabled={updating[item.product]}
                            className="text-red-600 hover:text-red-800 text-sm font-medium transition"
                          >
                            <Trash2 className="w-4 h-4" /> Remove
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {items.some((i) => i.outOfStock) && (
                  <div className="p-4 bg-red-50 border border-red-100 text-red-700 text-sm">
                    Some items are out of stock. Please adjust quantities before checkout.
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="lg:w-1/4">
            <div className="bg-white rounded-2xl border border-slate-200 p-6 shadow-sm sticky top-6">
              <h2 className="text-lg font-bold text-slate-900 mb-4">Order Summary</h2>
              <div className="space-y-4 mb-6">
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Subtotal ({itemCount} item{itemCount !== 1 ? "s" : ""})</span>
                  <span className="font-medium text-slate-900">Tk {money(subtotal)}</span>
                </div>
                <div className="flex justify-between text-sm">
                  <span className="text-slate-500">Shipping</span>
                  <span className="font-medium text-slate-900">Tk {money(shippingFee)}</span>
                </div>
                <div className="h-px bg-slate-100" />
                <div className="flex justify-between text-base font-bold text-slate-900">
                  <span>Total</span>
                  <span>Tk {money(total)}</span>
                </div>
              </div>
              <button
                onClick={proceedCheckout}
                disabled={!items.length || items.some((i) => i.outOfStock)}
                className={`w-full py-3 rounded-xl font-bold text-white transition disabled:opacity-50 disabled:cursor-not-allowed ${
                  !items.length || items.some((i) => i.outOfStock)
                    ? "bg-slate-300 text-slate-500"
                    : "bg-emerald-600 hover:bg-emerald-700"
                }`}
              >
                {items.length === 0 ? "Your cart is empty" : "Proceed to Checkout"}
              </button>
              {clearCart && items.length > 0 && (
                <button
                  onClick={clearCart}
                  className="mt-3 w-full py-2 rounded-xl border border-slate-200 text-sm font-medium text-slate-600 hover:bg-slate-50 transition"
                >
                  Clear cart
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}