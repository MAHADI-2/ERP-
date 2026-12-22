import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, CalendarDays, Package, Download, RefreshCw, ShoppingBag } from "lucide-react";
import API from "../services/api";
import { useAuth } from "../context/AuthContext";
import ProductImage from "../componant/product/ProductImage";

const money = (amount) => Number(amount || 0).toLocaleString("en-BD");
const resolveImage = (url) => {
  if (!url) return "";
  if (/^https?:\/\//i.test(url)) return url;
  const base = import.meta.env.VITE_API_BASE_URL;
  const origin = base ? base.replace(/\/api\/v1.*$/, "") : "";
  return origin ? `${origin}${url}` : url;
};
const modelFor = (item) => item.model
  || item.specs?.Model
  || item.specs?.["Model Number"]
  || item.specs?.Variant
  || item.product?.specs?.Model
  || item.product?.specs?.["Model Number"]
  || item.product?.specs?.Variant
  || item.product?.productCode
  || item.sku
  || "Standard";

const downloadVoucher = async (order) => {
  try {
    const res = await API.get(`/orders/${order._id}/voucher`, {
      responseType: "blob",
      timeout: 30000,
    });
    if (!res.data || res.data.size === 0) {
      throw new Error("The server returned an empty PDF");
    }
    const contentType = res.headers["content-type"] || "";
    if (!contentType.includes("application/pdf")) {
      let errorMessage = "Unable to download voucher";
      try {
        const message = await res.data.text?.();
        const parsed = message ? JSON.parse(message) : null;
        if (parsed?.message) errorMessage = parsed.message;
      } catch { /* Keep the fallback message for non-JSON errors. */ }
      throw new Error(errorMessage);
    }
    const blob = new Blob([res.data], { type: "application/pdf" });
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `order-voucher-${order.orderNumber || order._id}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => window.URL.revokeObjectURL(url), 100);
  } catch (err) {
    let apiMessage = "";
    const responseData = err.response?.data;
    if (responseData?.text) {
      try {
        const parsed = JSON.parse(await responseData.text());
        apiMessage = parsed?.message || "";
      } catch { /* Ignore unreadable error bodies. */ }
    }
    throw new Error(apiMessage || err.response?.data?.message || err.message || "Unable to download voucher");
  }
};

export default function OrdersPage() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [orders, setOrders] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [downloading, setDownloading] = useState("");
  const [paying, setPaying] = useState("");
  const [cancelModal, setCancelModal] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelDetail, setCancelDetail] = useState("");
  const [cancelling, setCancelling] = useState("");

  const canCustomerCancel = (order) => {
    if (!["pending", "confirmed"].includes(order.orderStatus)) return false;
    if (order.paymentStatus === "paid") return false;
    if (order.paymentMethod === "COD") {
      return Date.now() - new Date(order.createdAt).getTime() <= 60 * 60 * 1000;
    }
    return ["ONLINE", "SSLCOMMERZ", "EMI"].includes(order.paymentMethod)
      && ["pending", "failed"].includes(order.paymentStatus);
  };

  const loadOrders = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await API.get("/orders/my");
      setOrders(Array.isArray(data.data) ? data.data : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load your orders");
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

  const handleDownload = async (order) => {
    setDownloading(order._id);
    try {
      await downloadVoucher(order);
    } catch (err) {
      setError(err.message || "Failed to download voucher");
    } finally {
      setDownloading("");
    }
  };

  const handlePayNow = async (order) => {
    setPaying(order._id);
    setError("");
    try {
      const { data } = await API.post(`/orders/${order._id}/pay`);
      const gatewayUrl = data?.data?.gatewayUrl ?? data?.gatewayUrl;
      if (!gatewayUrl) throw new Error("The payment gateway did not return a checkout URL");
      window.location.replace(gatewayUrl);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to start payment");
    } finally {
      setPaying("");
    }
  };

  const openCancelModal = (order) => {
    setCancelModal(order);
    setCancelReason("");
    setCancelDetail("");
  };

  const submitCancel = async () => {
    if (!cancelModal || !cancelReason) {
      setError("Please select a cancellation reason");
      return;
    }
    setCancelling(cancelModal._id);
    setError("");
    try {
      await API.post(`/orders/${cancelModal._id}/cancel`, {
        reason: cancelReason,
        detail: cancelDetail.trim() || undefined,
      });
      setCancelModal(null);
      await loadOrders();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to cancel order");
    } finally {
      setCancelling("");
    }
  };

  return (
    <main className="min-h-screen bg-slate-50 px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <Link to="/" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition hover:text-emerald-700">
          <ArrowLeft className="h-4 w-4" /> Home
        </Link>
        <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Your account</p>
            <h1 className="mt-1 text-3xl font-bold text-slate-900">My Orders</h1>
            <p className="mt-2 text-sm text-slate-500">Track purchases and download vouchers for your orders.</p>
          </div>
          <Link to="/" className="inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700">
            <ShoppingBag className="h-4 w-4" /> Home
          </Link>
        </div>

        {error && <div role="alert" className="mb-5 flex items-center justify-between gap-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          <span>{error}</span><button onClick={loadOrders} className="shrink-0 font-semibold underline">Try again</button>
        </div>}

        {loading ? (
          <div className="rounded-2xl border border-slate-200 bg-white py-16 text-center">
            <RefreshCw className="mx-auto h-8 w-8 animate-spin text-emerald-600" /><p className="mt-3 text-slate-600">Loading your orders...</p>
          </div>
        ) : !orders.length ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center shadow-sm">
            <Package className="mx-auto h-12 w-12 text-slate-300" />
            <h2 className="mt-4 text-xl font-bold text-slate-900">No orders yet</h2>
            <p className="mt-2 text-sm text-slate-500">Your purchases will appear here after you place an order.</p>
            <Link to="/" className="mt-6 inline-flex rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white transition hover:bg-emerald-700">Home</Link>
          </div>
        ) : (
          <div className="space-y-5">
            {orders.map((order) => {
              const isComplete = order.orderStatus === "delivered";
              const addr = order.shippingAddress || {};
              return (
                <article key={order._id} className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
                  <header className="flex flex-col gap-3 border-b border-slate-100 bg-slate-50/80 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                    <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm">
                      <div><span className="block text-xs text-slate-500">Order number</span><span className="font-semibold text-slate-900">{order.orderNumber}</span></div>
                      <div className="inline-flex items-center gap-1.5 text-slate-600"><CalendarDays className="h-4 w-4 text-slate-400" />{new Date(order.createdAt).toLocaleDateString()}</div>
                    </div>
                    <span className={`w-fit rounded-full px-3 py-1 text-xs font-bold capitalize ${isComplete ? "bg-emerald-100 text-emerald-800" : order.orderStatus === "cancelled" ? "bg-rose-100 text-rose-700" : "bg-amber-100 text-amber-800"}`}>
                      {order.orderStatus.replace(/-/g, " ")}
                    </span>
                  </header>
                  <div className="space-y-4 p-5 sm:p-6">
                    {order.items.map((item, index) => (
                      <div key={`${item.product?._id || item.product}-${index}`} className="flex flex-col gap-4 sm:flex-row sm:items-center">
                        <div className="h-20 w-20 shrink-0 overflow-hidden rounded-xl border border-slate-100 bg-slate-50 p-1">
                          {item.image ? (
                            <ProductImage
                              src={resolveImage(item.image)}
                              alt={item.name}
                              width="80"
                              height="80"
                            />
                          ) : (
                            <Package className="m-auto h-8 w-8 text-slate-300" />
                          )}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h2 className="font-semibold text-slate-900">{item.name}</h2>
                          <p className="mt-1 text-sm text-slate-500">Model / Variant: {modelFor(item)}</p>
                          <p className="mt-1 text-sm text-slate-500">Qty {item.qty} · <span className="font-semibold text-slate-800">Tk {money(item.price)} each</span></p>
                        </div>
                        <p className="shrink-0 font-bold text-slate-900">Tk {money(item.price * item.qty)}</p>
                      </div>
                    ))}
                    <div className="flex flex-col gap-4 border-t border-slate-100 pt-4 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0 text-sm">
                        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Transaction ID</span>
                        <span className="break-all font-mono text-slate-800">{order.tranId || "Not assigned"}</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        <p className="font-bold text-slate-900">Total: Tk {money(order.total)}</p>
                        {["ONLINE", "SSLCOMMERZ", "EMI"].includes(order.paymentMethod)
                          && order.paymentStatus !== "paid"
                          && !["cancelled", "delivered"].includes(order.orderStatus) && (
                            <button
                              type="button"
                              onClick={() => handlePayNow(order)}
                              disabled={paying === order._id}
                              className="inline-flex items-center justify-center gap-2 rounded-xl border border-blue-200 px-4 py-2.5 text-sm font-semibold text-blue-700 transition hover:border-blue-300 hover:bg-blue-50 disabled:opacity-50"
                            >
                              {paying === order._id ? "Opening payment..." : "Pay Now"}
                            </button>
                          )}
                        {canCustomerCancel(order) && (
                          <button
                            type="button"
                            onClick={() => openCancelModal(order)}
                            className="inline-flex items-center justify-center rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-700 transition hover:border-rose-300 hover:bg-rose-50"
                          >
                            Cancel Order
                          </button>
                        )}
                        <button type="button" onClick={() => handleDownload(order)} disabled={downloading === order._id} className="inline-flex items-center justify-center gap-2 rounded-xl border border-emerald-200 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition hover:border-emerald-300 hover:bg-emerald-50 disabled:opacity-50">
                          <Download className="h-4 w-4" /> {downloading === order._id ? "Preparing..." : "Download Voucher (PDF)"}
                        </button>
                      </div>
                    </div>
                    <div className="mt-4 pt-4 border-t border-slate-100 grid gap-2 sm:grid-cols-2 text-sm">
                      <div>
                        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Payment Method</span>
                        <span className="text-slate-700">{order.paymentMethod}</span>
                      </div>
                      <div>
                        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Payment Status</span>
                        <span className={`text-slate-700 capitalize`}>{order.paymentStatus}</span>
                      </div>
                      <div>
                        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Subtotal</span>
                        <span className="text-slate-700">Tk {money(order.subtotal)}</span>
                      </div>
                      <div>
                        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Discount</span>
                        <span className="text-slate-700">Tk {money(order.discount || 0)}</span>
                      </div>
                      <div>
                        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Delivery Charge</span>
                        <span className="text-slate-700">Tk {money(order.shippingFee || 0)}</span>
                      </div>
                      <div>
                        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Total</span>
                        <span className="font-bold text-slate-900">Tk {money(order.total)}</span>
                      </div>
                      <div className="sm:col-span-2">
                        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Delivery Address</span>
                        <span className="text-slate-700">{addr.address}, {addr.district || addr.city}, {addr.division || addr.area}</span>
                      </div>
                      <div className="sm:col-span-2">
                        <span className="block text-xs font-semibold uppercase tracking-wide text-slate-500">Contact</span>
                        <span className="text-slate-700">{addr.phone || "—"}</span>
                      </div>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
        {cancelModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 px-4" role="dialog" aria-modal="true">
            <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
              <h2 className="text-lg font-bold text-slate-900">Cancel order {cancelModal.orderNumber}</h2>
              <p className="mt-2 text-sm text-slate-500">
                {cancelModal.paymentMethod === "COD"
                  ? "Cash on Delivery orders can be cancelled within 1 hour of placement."
                  : "Unpaid online orders can be cancelled before payment is completed."}
              </p>
              <label className="mt-5 block text-sm font-semibold text-slate-700">
                Cancellation reason
                <select
                  value={cancelReason}
                  onChange={(e) => setCancelReason(e.target.value)}
                  className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2.5 text-sm outline-none focus:border-rose-500"
                >
                  <option value="">Select a reason</option>
                  <option value="mind-change">Mind changed</option>
                  <option value="want-different-product">Want to order something different</option>
                  <option value="wrong-address">Wrong delivery address</option>
                  <option value="wrong-product">Wrong product or variant selected</option>
                  <option value="duplicate-order">Duplicate order</option>
                  <option value="delivery-too-long">Delivery time is too long</option>
                  <option value="no-longer-needed">No longer needed</option>
                  <option value="other">Other</option>
                </select>
              </label>
              {cancelReason === "other" && (
                <label className="mt-3 block text-sm font-semibold text-slate-700">
                  Details
                  <textarea
                    rows={3}
                    value={cancelDetail}
                    onChange={(e) => setCancelDetail(e.target.value)}
                    className="mt-2 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-rose-500"
                    placeholder="Briefly explain the reason"
                  />
                </label>
              )}
              <div className="mt-6 flex justify-end gap-3">
                <button
                  type="button"
                  onClick={() => setCancelModal(null)}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700"
                >
                  Keep Order
                </button>
                <button
                  type="button"
                  onClick={submitCancel}
                  disabled={!cancelReason || cancelling === cancelModal._id}
                  className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {cancelling === cancelModal._id ? "Cancelling..." : "Submit Cancellation"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
