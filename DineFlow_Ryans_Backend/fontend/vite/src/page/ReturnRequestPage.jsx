import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, RefreshCw, Package, Image as FileImage } from "lucide-react";
import API from "../services/api";
import { useAuth } from "../context/AuthContext";
import ProductImage from "../componant/product/ProductImage";

const moneyFmt = (n) => Number(n || 0).toLocaleString("en-BD");
const itemId = (value) => String(typeof value === "object" ? value?._id : value);
const itemSelectionKey = (item) =>
  `${itemId(item.product)}:${item.productVariant ? itemId(item.productVariant) : ""}`;

export default function ReturnRequestPage() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [selectedOrder, setSelectedOrder] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [returnLoading, setReturnLoading] = useState(false);
  const [returnWindow, setReturnWindow] = useState(null);
  const [selectedItems, setSelectedItems] = useState({});
  const [reason, setReason] = useState("");
  const [description, setDescription] = useState("");
  const [images, setImages] = useState([]);

  const imageInputRef = useRef(null);

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await API.get("/orders/my");
      const list = Array.isArray(data.data) ? data.data : [];
      setOrders(list.filter((o) => o.orderStatus === "delivered"));
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load orders");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!userInfo) {
      navigate("/login");
      return;
    }
    loadOrders();
  }, [userInfo, navigate, loadOrders]);

  const loadReturnWindow = useCallback(async () => {
    try {
      const { data } = await API.get("/returns/window-config");
      setReturnWindow(data.data);
    } catch (err) {
      // Non-fatal - use defaults
    }
  }, []);

  useEffect(() => {
    loadReturnWindow();
  }, [loadReturnWindow]);

  const toggleItem = (itemId, qty) => {
    setSelectedItems((prev) => {
      const next = { ...prev };
      if (qty > 0) next[itemId] = qty;
      else delete next[itemId];
      return next;
    });
  };

  const handleImageChange = (e) => {
    const files = Array.from(e.target.files);
    const newImages = [];
    for (const f of files) {
      if (f.type.startsWith("image/")) {
        newImages.push(URL.createObjectURL(f));
      }
    }
    setImages((prev) => [...prev, ...newImages]);
    e.target.value = "";
  };

  const removeImage = (idx) => {
    setImages((prev) => prev.filter((_, i) => i !== idx));
  };

  const submitReturn = async (e) => {
    e.preventDefault();
    if (!selectedOrder) return;
    if (Object.keys(selectedItems).length === 0) {
      setError("Please select at least one item to return");
      return;
    }
    if (!reason.trim()) {
      setError("Return reason is required");
      return;
    }

    setReturnLoading(true);
    setError("");
    try {
      const idempotencyKey = `ret-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      const items = Object.entries(selectedItems).map(([key, qty]) => {
        const [product, productVariant] = key.split(":");
        return {
          product,
          ...(productVariant ? { productVariant } : {}),
          qty: Number(qty),
        };
      });
      await API.post("/returns", {
        orderId: selectedOrder._id,
        idempotencyKey,
        items,
        reason: reason.trim(),
        description: description.trim(),
        images,
      });
      setReturnLoading(false);
      navigate("/orders");
    } catch (err) {
      setReturnLoading(false);
      setError(err.response?.data?.message || err.message || "Failed to submit return request");
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-slate-600">Loading your orders...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <Link to="/orders" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-emerald-700">
          <ArrowLeft className="h-4 w-4" /> My Orders
        </Link>
        <h1 className="text-2xl font-bold text-slate-900 mb-2">Request a Return</h1>
        <p className="text-slate-600 mb-6">Select an order and the items you'd like to return.</p>

        {error && (
          <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>
        )}

        {/* Step 1: Select Order */}
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm mb-6">
          <h2 className="text-lg font-bold text-slate-900 mb-4">1. Select Order</h2>
          {orders.length === 0 ? (
            <div className="text-center py-10 text-slate-500">
              <Package className="mx-auto h-12 w-12 mb-3 opacity-50" />
              <p>No delivered orders available for return.</p>
            </div>
          ) : (
            <div className="space-y-3">
              {orders.map((order) => {
                const totalItems = order.items.reduce((s, i) => s + i.qty, 0);
                return (
                  <button
                    key={order._id}
                    onClick={() => setSelectedOrder(selectedOrder?._id === order._id ? null : order)}
                    className={`w-full flex items-center justify-between gap-4 rounded-xl border p-4 transition ${selectedOrder?._id === order._id ? "border-emerald-500 bg-emerald-50" : "border-slate-200 hover:border-slate-300"}`}
                  >
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-900">{order.orderNumber}</span>
                        <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-xs font-semibold text-emerald-700">Delivered</span>
                      </div>
                      <p className="text-sm text-slate-600 mt-1">
                        {new Date(order.createdAt).toLocaleDateString()} · {totalItems} items
                      </p>
                      <p className="text-sm font-medium text-slate-900 mt-1">Total: ৳ {moneyFmt(order.total)}</p>
                    </div>
                    {selectedOrder?._id === order._id && <span className="text-emerald-600">Selected</span>}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Step 2: Select Items & Details */}
        {selectedOrder && (
          <>
            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm mb-6">
              <div className="flex items-center justify-between mb-4">
                <h2 className="text-lg font-bold text-slate-900">2. Select Items to Return</h2>
                <Link to="/orders" className="text-sm text-emerald-600 hover:underline">Change order</Link>
              </div>
              <div className="space-y-3">
                {selectedOrder.items.map((item) => {
                  const selectionKey = itemSelectionKey(item);
                  const alreadySelected = selectedItems[selectionKey] || 0;
                  return (
                    <div key={selectionKey} className="flex items-start justify-between gap-4 rounded-xl border border-slate-200 p-4">
                      <div className="flex-1">
                        <div className="flex items-center gap-3">
                          {item.image ? (
                            <ProductImage src={item.image} alt={item.name} width="48" height="48" lazy={false} />
                          ) : (
                            <Package className="w-12 h-12 rounded-lg bg-slate-100 text-slate-400" />
                          )}
                          <div>
                            <h3 className="font-semibold text-slate-900">{item.name}</h3>
                            <p className="text-sm text-slate-600">{item.sku || "No SKU"} · ৳ {moneyFmt(item.price)} each</p>
                          </div>
                        </div>
                        <p className="text-sm text-slate-500 mt-1">Purchased qty: {item.qty}</p>
                      </div>
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-2 cursor-pointer">
                          <input
                            type="number"
                            min="1"
                            max={item.qty}
                            value={alreadySelected || ""}
                            onChange={(e) => toggleItem(selectionKey, Number(e.target.value))}
                            className="w-16 rounded border border-slate-300 bg-white px-2 py-1.5 text-sm focus:border-emerald-500 outline-none"
                          />
                          <span className="text-sm font-medium text-slate-700">Qty</span>
                        </label>
                        <span className="text-xs text-slate-400">max {item.qty}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm mb-6">
              <h2 className="text-lg font-bold text-slate-900 mb-4">3. Return Details</h2>
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="col-span-full sm:col-span-2">
                  <label className="block text-sm font-medium text-slate-700 mb-1">Return Reason <span className="text-rose-500">*</span></label>
                  <select
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500"
                  >
                    <option value="">Select a reason</option>
                    <option value="defective">Defective / Damaged Item</option>
                    <option value="not-as-described">Not as Described</option>
                    <option value="wrong-item">Wrong Item Received</option>
                    <option value="changed-mind">Changed My Mind</option>
                    <option value="late-delivery">Late Delivery</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <div className="col-span-full">
                  <label className="block text-sm font-medium text-slate-700 mb-1">Description (optional)</label>
                  <textarea
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    rows="3"
                    className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500"
                    placeholder="Tell us more about why you're returning this item..."
                  ></textarea>
                </div>
                <div className="col-span-full">
                  <label className="block text-sm font-medium text-slate-700 mb-1">Photos (optional)</label>
                  <div className="flex items-end gap-2">
                    <input
                      ref={imageInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      onChange={handleImageChange}
                      className="sr-only"
                    />
                    <button
                      type="button"
                      onClick={() => imageInputRef.current.click()}
                      className="flex items-center gap-2 rounded-xl border border-slate-300 border-dashed bg-white px-4 py-2.5 text-sm text-slate-600 hover:border-emerald-300 hover:text-emerald-600 transition"
                    >
                      <FileImage className="h-4 w-4" /> Add Photos
                    </button>
                    {images.length > 0 && (
                      <span className="text-xs text-slate-500">{images.length} image(s) attached</span>
                    )}
                  </div>
                  {images.length > 0 && (
                    <div className="flex flex-wrap gap-2 mt-2">
                      {images.map((img, idx) => (
                        <div key={idx} className="relative">
                          <img src={img} alt="Return photo" className="w-24 h-24 rounded object-cover" />
                          <button
                            type="button"
                            onClick={() => removeImage(idx)}
                            className="absolute -right-1 -top-1 bg-rose-500 text-white rounded-full w-5 h-5 text-xs flex items-center justify-center"
                            onClickCapture={(e) => e.stopPropagation()}
                          >
                            ×
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-6 flex justify-end">
                <button
                  type="button"
                  onClick={submitReturn}
                  disabled={returnLoading || !reason.trim() || Object.keys(selectedItems).length === 0}
                  className="rounded-xl bg-emerald-600 px-6 py-3 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50 disabled:cursor-not-allowed transition"
                >
                  {returnLoading ? "Submitting..." : "Submit Return Request"}
                </button>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}
