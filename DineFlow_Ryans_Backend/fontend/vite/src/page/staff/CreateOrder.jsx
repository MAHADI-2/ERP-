import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, Plus, Trash2, Search, Phone, MapPin, RefreshCw } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "../admin/utils.js";

export default function CreateOrder() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [customer, setCustomer] = useState({
    name: "",
    phone: "",
    email: "",
    address: { street: "", city: "", district: "", division: "", postalCode: "" },
  });
  const [items, setItems] = useState([]);
  const [paymentMethod, setPaymentMethod] = useState("COD");
  const [specialInstructions, setSpecialInstructions] = useState("");
  const [productSearch, setProductSearch] = useState("");
  const [products, setProducts] = useState([]);
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchError, setSearchError] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const productInputRef = useRef(null);

  useEffect(() => {
    const query = productSearch.trim();
    setProducts([]);
    setSearchError("");
    if (!query) {
      setSearchLoading(false);
      return undefined;
    }

    const controller = new AbortController();
    setSearchLoading(true);
    const timeoutId = setTimeout(async () => {
      try {
        const { data } = await API.get("/products", {
          params: {
            search: query,
            limit: 10,
            company: userInfo?.company,
          },
          signal: controller.signal,
        });
        const payload = data?.data ?? data;
        const list = Array.isArray(payload)
          ? payload
          : Array.isArray(payload?.products)
            ? payload.products
            : Array.isArray(payload?.items)
              ? payload.items
              : [];
        setProducts(list.slice(0, 10));
      } catch (err) {
        if (!controller.signal.aborted) {
          setProducts([]);
          setSearchError(err.response?.data?.message || "Unable to search products. Please try again.");
        }
      } finally {
        if (!controller.signal.aborted) setSearchLoading(false);
      }
    }, 250);

    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [productSearch, userInfo?.company]);

  useEffect(() => {
    const role = String(userInfo?.role || "").toLowerCase();
    if (!userInfo || role === "user" || role === "customer") {
      navigate(role === "user" || role === "customer" ? "/" : "/login");
      return;
    }
  }, [userInfo, navigate]);

  const addProduct = (product) => {
    setItems((prev) => {
      const exists = prev.find((i) => String(i.productId) === String(product._id));
      if (exists) {
        return prev.map((i) => String(i.productId) === String(product._id) ? { ...i, qty: i.qty + 1 } : i);
      }
    return [...prev, {
      productId: product._id,
      productName: product.name,
      price: product.price,
      stock: product.availableStock ?? product.stock,
      qty: 1,
    }];
    });
    setProductSearch("");
    setProducts([]);
    if (productInputRef.current) productInputRef.current.value = "";
    productInputRef.current?.focus();
  };

  const updateQty = (productId, delta) => {
    setItems((prev) => {
      const next = prev.map((i) => {
        if (String(i.productId) !== String(productId)) return i;
        const qty = Math.max(0, i.qty + delta);
        return qty === 0 ? null : { ...i, qty };
      }).filter(Boolean);
      return next;
    });
  };

  const removeItem = (productId) => {
    setItems((prev) => prev.filter((i) => String(i.productId) !== String(productId)));
  };

  const subtotal = items.reduce((sum, i) => sum + Number(i.price || 0) * i.qty, 0);

  const createOrder = async (e) => {
    e.preventDefault();
    setError(""); setSuccess("");
    if (!customer.name.trim()) { setError("Customer name is required"); return; }
    if (!customer.phone.trim()) { setError("Customer phone is required"); return; }
    if (!customer.address.street.trim()) { setError("Delivery street/house is required"); return; }
    if (!customer.address.city.trim()) { setError("Delivery city is required"); return; }
    if (["ONLINE", "SSLCOMMERZ", "EMI"].includes(paymentMethod) &&
      (!customer.email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customer.email.trim()))) {
      setError("A valid customer email is required for online payment");
      return;
    }
    if (!items.length) { setError("Add at least one product"); return; }

    // Verify stock availability against the selected warehouse inventory before
    // submitting. Never allow ordering more than what is available.
    for (const item of items) {
      const available = Number(item.stock || 0);
      if (available <= 0) {
        setError(`${item.productName} is out of stock and cannot be ordered.`);
        return;
      }
      if (item.qty > available) {
        setError(`Only ${available} unit${available === 1 ? "" : "s"} of ${item.productName} are available.`);
        return;
      }
    }

    setSaving(true);
    try {
      const orderRes = await API.post("/orders", {
        shippingAddress: {
          name: customer.name.trim(),
          phone: customer.phone.trim(),
          email: customer.email.trim() || undefined,
          address: customer.address.street.trim(),
          city: customer.address.city.trim(),
          district: customer.address.district.trim() || undefined,
          division: customer.address.division.trim() || undefined,
          postalCode: customer.address.postalCode.trim() || undefined,
        },
        paymentMethod,
        items: items.map((i) => ({ product: i.productId, qty: i.qty })),
        note: specialInstructions.trim() || undefined,
      });
      const order = orderRes.data?.data ?? orderRes.data ?? {};
      const paymentUrl = orderRes.data?.paymentUrl || orderRes.data?.data?.paymentUrl;

      // Auto-create a pending follow-up task for the new order so the sales
      // rep can call the customer and verify/correct the delivery address
      // before the product is loaded into the delivery vehicle. Completing it
      // persists the follow-up state on this order only.
      try {
        await API.post("/customer-tasks", {
          customerName: customer.name.trim(),
          title: `Follow-up — Order ${order.orderNumber || ""}`.trim(),
          description: specialInstructions.trim() || undefined,
          type: "follow-up",
          assignedTo: userInfo?.id,
          assignedToName: userInfo?.name || "",
          priority: "high",
          relatedOrder: order._id || undefined,
          relatedOrderNumber: order.orderNumber || undefined,
        });
      } catch {
        // Follow-up creation is best-effort; never block order creation.
      }

      if (paymentMethod === "ONLINE" && paymentUrl) {
        window.location.replace(paymentUrl);
        return;
      }

      setSuccess(paymentMethod === "ONLINE"
        ? "Order created, but payment could not be started. It remains pending; use Pay Online from Orders."
        : "Order created successfully");
      setItems([]);
      setCustomer({ name: "", phone: "", email: "", address: { street: "", city: "", district: "", division: "", postalCode: "" } });
      setSpecialInstructions("");
      setPaymentMethod("COD");
      setSaving(false);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to create order");
    } finally {
      setSaving(false);
    }
  };

  if (success) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-md">
          <div className="rounded-2xl border border-emerald-200 bg-emerald-50 px-6 py-10 text-center shadow-sm">
            <RefreshCw className="mx-auto mb-3 h-8 w-8 text-emerald-600" />
            <h2 className="text-xl font-bold text-slate-900">Order Created</h2>
            <p className="mt-2 text-slate-600">{success}</p>
            <div className="mt-6">
              <Link to="/staff/orders" className="inline-flex items-center gap-1.5 rounded-xl bg-[#0b132b] px-4 py-2 text-white text-sm font-medium hover:bg-[#111827]">View Orders</Link>
              <Link to="/staff/orders/create" className="ml-3 inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">Create Another</Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/staff/orders" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Orders
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Create Order</h1>
          </div>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <form onSubmit={createOrder} className="p-6 sm:p-8 space-y-6">
            {/* Customer */}
            <section className="border-b border-slate-100 pb-6">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-700 uppercase tracking-wider">
                <Phone className="h-4 w-4" /> Customer Details
              </h2>
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-500">Customer Name</label>
                  <input
                    required
                    value={customer.name}
                    onChange={(e) => setCustomer((p) => ({ ...p, name: e.target.value }))}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                    placeholder="e.g. Mahadi Hasan"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-500">Phone Number</label>
                  <input
                    required
                    type="tel"
                    value={customer.phone}
                    onChange={(e) => setCustomer((p) => ({ ...p, phone: e.target.value }))}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                    placeholder="+8801XXXXXXXXX"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-500">Email</label>
                  <input
                    type="email"
                    value={customer.email}
                    onChange={(e) => setCustomer((p) => ({ ...p, email: e.target.value }))}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                    placeholder="customer@example.com"
                  />
                </div>
              </div>
            </section>

            {/* Delivery Address */}
            <section className="border-b border-slate-100 pb-6">
              <h2 className="flex items-center gap-2 text-sm font-bold text-slate-700 uppercase tracking-wider">
                <MapPin className="h-4 w-4" /> Delivery Address
              </h2>
              <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-500">Street / House</label>
                  <input
                    value={customer.address.street}
                    onChange={(e) => setCustomer((p) => ({ ...p, address: { ...p.address, street: e.target.value } }))}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                    placeholder="House / Road"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-500">City</label>
                  <input
                    required
                    value={customer.address.city}
                    onChange={(e) => setCustomer((p) => ({ ...p, address: { ...p.address, city: e.target.value } }))}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                    placeholder="Dhaka"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-500">District</label>
                  <input
                    value={customer.address.district}
                    onChange={(e) => setCustomer((p) => ({ ...p, address: { ...p.address, district: e.target.value } }))}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                    placeholder="Dhaka"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs font-semibold text-slate-500">Division</label>
                  <input
                    value={customer.address.division}
                    onChange={(e) => setCustomer((p) => ({ ...p, address: { ...p.address, division: e.target.value } }))}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                    placeholder="Dhaka"
                  />
                </div>
              </div>
            </section>

            {/* Products */}
            <section className="border-b border-slate-100 pb-6">
              <div className="flex items-center gap-2 mb-3">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-700 uppercase tracking-wider">
                  <Plus className="h-4 w-4" /> Products
                </h2>
              </div>
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2">
                  <div className="relative">
                    <Search className="absolute left-3 top-3 w-4 h-4 text-slate-400" />
                    <input
                      ref={productInputRef}
                      value={productSearch}
                      onChange={(e) => setProductSearch(e.target.value)}
                      className="w-full pl-10 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                      placeholder="Search products..."
                    />
                  </div>
                  {searchError && (
                    <div className="mt-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
                      {searchError}
                    </div>
                  )}
                  {searchLoading && !products.length && (
                    <div className="mt-1 rounded-lg border border-slate-200 bg-white px-3 py-4 text-xs text-slate-500 italic">Searching products…</div>
                  )}
                  {products.length > 0 && (
                    <div className="mt-1 rounded-lg border border-slate-200 bg-white shadow-sm max-h-48 overflow-y-auto z-10">
                      {products.map((p) => {
                        const available = Number(p.availableStock ?? (p.stock || 0));
                        return (
                          <button
                            key={p._id}
                            type="button"
                            disabled={available <= 0}
                            onClick={() => addProduct(p)}
                            className="w-full flex items-center justify-between px-3 py-2 text-left text-sm text-slate-700 hover:bg-emerald-50 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <div className="flex-1">
                              <div className="font-medium">{p.name}</div>
                              <div className="text-xs text-slate-500">{p.sku || ""}{p.barcode ? ` · ${p.barcode}` : ""}</div>
                              <div className={`text-xs font-semibold mt-0.5 ${available <= 0 ? "text-rose-600" : "text-emerald-600"}`}>
                                {available <= 0 ? "Out of stock" : `৳ ${money(p.price || 0)} · ${available} available`}
                              </div>
                            </div>
                            <span className="text-xs text-emerald-600 font-semibold">৳ {money(p.price || 0)}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {!searchError && !searchLoading && productSearch.trim() && products.length === 0 && (
                    <div className="mt-1 rounded-lg border border-slate-200 bg-white px-3 py-4 text-xs text-slate-500 text-center">No products found matching your search.</div>
                  )}
                </div>
                <div className="flex flex-col gap-4 lg:col-span-1">
                  <div>
                    <h3 className="text-xs font-bold text-slate-700 uppercase tracking-wider mb-3">Order Items</h3>
                    {items.length === 0 ? (
                      <div className="rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-6 text-center text-xs text-slate-500 italic">No items added</div>
                    ) : (
                      <div className="divide-y divide-slate-100">
                        {items.map((item) => (
                          <div key={item.productId} className="flex items-center justify-between px-3 py-2.5 bg-white rounded-lg">
                            <div>
                              <div className="text-sm font-medium text-slate-900">{item.productName}</div>
                              <div className="text-xs text-slate-500">৳ {money(item.price || 0)} each</div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={() => updateQty(item.productId, -1)}
                                className="w-7 h-7 rounded border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-emerald-50 hover:border-emerald-300"
                                disabled={item.qty <= 1}
                              >
                                −
                              </button>
                              <span className="w-6 text-center text-sm font-medium text-slate-900">{item.qty}</span>
                              <button
                                type="button"
                                onClick={() => updateQty(item.productId, 1)}
                                className="w-7 h-7 rounded border border-slate-300 bg-white text-xs font-bold text-slate-700 hover:bg-emerald-50 hover:border-emerald-300"
                              >
                                +
                              </button>
                              <button
                                type="button"
                                onClick={() => removeItem(item.productId)}
                                className="ml-2 text-rose-500 hover:text-rose-700"
                              >
                                <Trash2 className="h-4 w-4" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                  <div className="mt-auto pt-4 border-t border-slate-200">
                    <div className="flex justify-between text-sm font-bold text-slate-900 mb-1">
                      <span>Subtotal</span>
                      <span>৳ {money(subtotal)}</span>
                    </div>
                    <div className="flex justify-between text-xs text-slate-500 mb-4">
                      <span>Items</span>
                      <span>{items.reduce((s, i) => s + i.qty, 0)}</span>
                    </div>
                  </div>
                </div>
              </div>
            </section>

            {/* Payment & Instructions */}
            <section className="pb-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">Payment Method</label>
                  <div className="rounded-lg border border-slate-300 bg-white">
                    <label className="flex items-center gap-3 px-3 py-2 cursor-pointer border-b border-slate-100 last:border-0">
                      <input type="radio" name="paymentMethod" value="COD" checked={paymentMethod === "COD"} onChange={() => setPaymentMethod("COD")} className="text-emerald-600" />
                      <span className="text-sm text-slate-700">Cash on Delivery</span>
                    </label>
                    <label className="flex items-center gap-3 px-3 py-2 cursor-pointer">
                      <input type="radio" name="paymentMethod" value="ONLINE" checked={paymentMethod === "ONLINE"} onChange={() => setPaymentMethod("ONLINE")} className="text-emerald-600" />
                      <span className="text-sm text-slate-700">Online Payment</span>
                    </label>
                  </div>
                </div>
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-bold text-slate-700 uppercase tracking-wider">Special Instructions</label>
                  <textarea
                    value={specialInstructions}
                    onChange={(e) => setSpecialInstructions(e.target.value)}
                    rows={3}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                    placeholder="Customer special instructions (e.g. call before delivery, leave at door)..."
                  />
                </div>
              </div>
            </section>

            <div className="pt-4 flex justify-end">
              <button
                type="submit"
                disabled={saving || !items.length}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0b132b] px-6 py-2.5 text-white text-sm font-semibold hover:bg-[#111827] disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {saving ? "Creating..." : "Create Order"}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
