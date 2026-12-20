import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, BriefcaseBusiness, Building2, CreditCard, House, LoaderCircle, MapPin, ShieldCheck, Banknote } from "lucide-react";
import API, { PAYMENT_API } from "../services/api";
import { useAuth } from "../context/AuthContext";

const money = (amount, currency = "BDT") => {
  const v = Number(amount || 0);
  if (currency === "BDT") return v.toLocaleString("en-US");
  return v.toLocaleString("en-US", { style: "currency", currency });
};

const emptyAddress = { division: "", district: "", address: "", addressType: "", country: "Bangladesh" };

const profileAddress = (user) => {
  const saved = user?.addresses?.find((address) => address.isDefault) || user?.addresses?.[0];
  if (!saved) return null;
  return {
    division: saved.division || saved.area || "",
    district: saved.district || saved.city || "",
    address: saved.address || "",
    city: saved.city || saved.district || "",
    country: saved.country || "Bangladesh",
    addressType: saved.label === "Office" ? "Office" : "Home",
  };
};

export default function CheckoutPage() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [cart, setCart] = useState({ items: [], subtotal: 0, shippingFee: 0, total: 0 });
  const [profile, setProfile] = useState(null);
  const [form, setForm] = useState(emptyAddress);
  const [paymentMethod, setPaymentMethod] = useState("COD");
  const [couponCode, setCouponCode] = useState("");
  const [couponDiscount, setCouponDiscount] = useState(0);
  const [couponError, setCouponError] = useState("");
  const [shipping, setShipping] = useState(0);
  const [tax, setTax] = useState(0);
  const [taxLabel, setTaxLabel] = useState("VAT (0.5%)");
  const [grandTotal, setGrandTotal] = useState(0);
  const [orderCurrency, setOrderCurrency] = useState("BDT");
  const [exchangeRate, setExchangeRate] = useState(1);
  const [loading, setLoading] = useState(true);
  const [pricingLoading, setPricingLoading] = useState(true);
  const [pricingError, setPricingError] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const fetchCartAndProfile = async () => {
    try {
      const [cartResponse, profileResponse] = await Promise.all([
        API.get("/cart"),
        API.get("/auth/me"),
      ]);
      setCart(cartResponse.data.data || { items: [], subtotal: 0 });
      setProfile(profileResponse.data.data || {});
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load checkout details");
    }
  };

  useEffect(() => {
    if (!userInfo) {
      navigate("/login");
      return;
    }
    fetchCartAndProfile().finally(() => setLoading(false));
  }, [navigate, userInfo]);

  const updateField = (event) => {
    const { name, value } = event.target;
    setForm((current) => ({ ...current, [name]: value }));
  };

  const useSavedAddress = () => {
    const saved = profileAddress(profile);
    if (saved) setForm((current) => ({ ...current, ...saved }));
  };

  const applyCoupon = async () => {
    if (!couponCode.trim()) return;
    setCouponError("");
    try {
      const { data } = await API.post("/coupons/validate", {
        code: couponCode.trim(),
        subtotal: cart.subtotal,
      });
      setCouponDiscount(data.data.discount || 0);
      setError("");
    } catch (err) {
      setCouponError(err.response?.data?.message || "Invalid coupon code");
      setCouponDiscount(0);
    }
  };

  useEffect(() => {
    if (loading || !userInfo) return undefined;
    let active = true;
    const fetchQuote = async () => {
      setPricingLoading(true);
      setPricingError("");
      try {
        const { data } = await API.get("/pricing/checkout", {
          params: {
            subtotal: cart.subtotal,
            discount: couponDiscount,
            country: form.country,
            division: form.division,
            district: form.district,
            city: form.district,
          },
        });
        if (!active) return;
        const quote = data.data;
        setShipping(quote.shippingFee);
        setTax(quote.taxAmount);
        setTaxLabel(quote.taxType === "percent" ? `VAT (${quote.taxRate}%)` : "VAT");
        setGrandTotal(quote.total);
      } catch (err) {
        if (active) setPricingError(err.response?.data?.message || err.message || "Unable to calculate checkout total");
      } finally {
        if (active) setPricingLoading(false);
      }
    };
    fetchQuote();
    return () => { active = false; };
  }, [loading, userInfo, cart.subtotal, couponDiscount, form.country, form.division, form.district]);

  const placeOrder = async (event) => {
    event.preventDefault();
    setError("");
    if (!["Home", "Office"].includes(form.addressType)) {
      setError("Choose whether this delivery address is Home or Office.");
      return;
    }
    if (!profile?.phone) {
      setError("Add a phone number to your profile before checking out.");
      return;
    }
    setSubmitting(true);
    try {
      const payload = {
        shippingAddress: {
          name: profile?.name || "",
          email: profile?.email || "",
          phone: profile?.phone || "",
          division: form.division.trim(),
          district: form.district.trim(),
          city: form.city || form.district || "",
          country: form.country || "Bangladesh",
          address: form.address.trim(),
          addressType: form.addressType,
        },
        paymentMethod,
        currency: orderCurrency,
        exchangeRate,
        items: cart.items.map(({ product, qty, productVariant }) => ({ product, qty, productVariant })),
        couponCode: couponCode.trim() || undefined,
      };
      if (paymentMethod === "SSLCOMMERZ") {
        const { data } = await PAYMENT_API.post("/payment/init", { ...payload, total_amount: grandTotal });
        const gatewayUrl = data.gatewayUrl || data.data?.gatewayUrl;
        if (!gatewayUrl) throw new Error("The payment gateway did not return a checkout URL");
        window.location.replace(gatewayUrl);
      } else {
        const { data } = await API.post("/orders", payload);
        if (data.data?.paymentUrl) window.location.replace(data.data.paymentUrl);
        else navigate("/orders");
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to place order");
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-5xl px-4 py-20 text-center text-slate-600">Loading checkout...</div>;
  }

  const savedAddressAvailable = Boolean(profileAddress(profile));
  const fieldClass = "w-full rounded-xl border border-slate-300 bg-white py-3 pl-10 pr-3.5 text-slate-900 outline-none transition focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100";

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10 sm:px-6">
      <div className="mx-auto max-w-5xl">
        <Link to="/cart" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-slate-600 transition hover:text-emerald-700">
          <ArrowLeft className="h-4 w-4" /> Back to cart
        </Link>
        <div className="grid gap-8 lg:grid-cols-[1fr_360px]">
          <form onSubmit={placeOrder} className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
            <div className="mb-6">
              <p className="text-sm font-semibold uppercase tracking-wide text-emerald-700">Secure checkout</p>
              <h1 className="mt-1 text-2xl font-bold text-slate-900">Delivery details</h1>
              <p className="mt-2 text-sm text-slate-500">Your name and email are securely taken from your account profile.</p>
            </div>

            {(error || pricingError) && <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{error || pricingError}</div>}
            {couponError && <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-700">{couponError}</div>}
            {!cart.items.length && (
              <div className="mb-6 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                Your cart is empty. <Link className="font-semibold underline" to="/cart">Return to your cart</Link>.
              </div>
            )}

            <div className="mb-6 flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <p className="font-semibold text-slate-900">{profile?.name || "Account profile"}</p>
                <p className="mt-1 text-sm text-slate-600">{profile?.email || "Email is managed by your account"}</p>
                <p className="text-sm text-slate-600">{profile?.phone || "Phone number not set"}</p>
              </div>
              {!profile?.phone && <Link to="/profile" className="text-sm font-semibold text-emerald-700 hover:underline">Update profile</Link>}
            </div>

            {savedAddressAvailable && (
              <button
                type="button"
                onClick={useSavedAddress}
                className="mb-5 inline-flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-semibold text-emerald-800 transition hover:border-emerald-300 hover:bg-emerald-100"
              >
                <MapPin className="h-4 w-4" /> Use Profile Address
              </button>
            )}

            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block text-sm font-medium text-slate-700">
                Country
                <select
                  name="country"
                  value={form.country}
                  onChange={updateField}
                  className={fieldClass}
                >
                  <option value="Bangladesh">Bangladesh</option>
                  <option value="USA">United States</option>
                  <option value="UK">United Kingdom</option>
                  <option value="IN">India</option>
                  <option value="AE">UAE</option>
                </select>
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Currency
                <select
                  name="currency"
                  value={orderCurrency}
                  onChange={(e) => setOrderCurrency(e.target.value)}
                  className={fieldClass}
                >
                  <option value="BDT">BDT (Bangladeshi Taka)</option>
                  <option value="USD">USD (US Dollar)</option>
                  <option value="EUR">EUR (Euro)</option>
                  <option value="GBP">GBP (British Pound)</option>
                </select>
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Exchange Rate (1 {orderCurrency} = ? BDT)
                <input
                  name="exchangeRate"
                  type="number"
                  step="0.0001"
                  value={exchangeRate || 1}
                  onChange={(e) => setExchangeRate(parseFloat(e.target.value) || 1)}
                  className={fieldClass}
                  placeholder="1.0000"
                />
              </label>
            </div>

            <div className="grid gap-5 sm:grid-cols-2">
              <label className="block text-sm font-medium text-slate-700">
                Division
                <span className="relative mt-1.5 block">
                  <Building2 className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input name="division" value={form.division} onChange={updateField} className={fieldClass} placeholder="e.g. Dhaka" />
                </span>
              </label>
              <label className="block text-sm font-medium text-slate-700">
                District
                <span className="relative mt-1.5 block">
                  <MapPin className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input name="district" value={form.district} onChange={updateField} className={fieldClass} placeholder="e.g. Dhaka" />
                </span>
              </label>
              <label className="block text-sm font-medium text-slate-700 sm:col-span-2">
                Detailed address
                <span className="relative mt-1.5 block">
                  <MapPin className="pointer-events-none absolute left-3 top-4 h-4 w-4 text-slate-400" />
                  <textarea name="address" value={form.address} onChange={updateField} required rows={3} autoComplete="street-address" className={`${fieldClass} resize-y`} placeholder="House, road, area and any delivery instructions" />
                </span>
              </label>
            </div>

            <fieldset className="mt-7">
              <legend className="mb-3 text-sm font-semibold text-slate-800">Address type <span className="text-rose-600">*</span></legend>
              <div className="grid gap-3 sm:grid-cols-2">
                {[
                  { value: "Home", Icon: House, hint: "Deliver to my home" },
                  { value: "Office", Icon: BriefcaseBusiness, hint: "Deliver to my workplace" },
                ].map(({ value, Icon, hint }) => (
                  <label key={value} className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition ${form.addressType === value ? "border-emerald-400 bg-emerald-50 ring-2 ring-emerald-100" : "border-slate-200 hover:border-slate-300"}`}>
                    <input type="radio" name="addressType" value={value} checked={form.addressType === value} onChange={updateField} required className="accent-emerald-600" />
                    <Icon className={`h-5 w-5 ${form.addressType === value ? "text-emerald-700" : "text-slate-400"}`} />
                    <span><span className="block font-semibold text-slate-900">{value}</span><span className="text-xs text-slate-500">{hint}</span></span>
                  </label>
                ))}
              </div>
            </fieldset>

            <div className="mb-6 flex items-center gap-3">
              <label className="flex items-center gap-3 cursor-pointer">
                <input type="checkbox" checked={couponCode.trim().length > 0} onChange={(e) => e.target.checked ? setCouponCode("") : null} className="accent-emerald-600" />
                <span className="text-sm text-slate-600">Have a coupon code?</span>
              </label>
              {couponCode.trim() && (
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value)}
                    className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500"
                    placeholder="Enter coupon code"
                  />
                  <button
                    onClick={applyCoupon}
                    className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700"
                  >
                    Apply
                  </button>
                </div>
              )}
            </div>

            <fieldset className="mt-7">
              <legend className="mb-3 text-sm font-semibold text-slate-800">Payment method <span className="text-rose-600">*</span></legend>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition ${paymentMethod === "COD" ? "border-emerald-400 bg-emerald-50 ring-2 ring-emerald-100" : "border-slate-200 hover:border-slate-300"}`}>
                  <input type="radio" name="paymentMethod" value="COD" checked={paymentMethod === "COD"} onChange={() => setPaymentMethod("COD")} required className="accent-emerald-600" />
                  <span>
                    <span className="block font-semibold text-slate-900">Cash on Delivery (COD)</span>
                    <span className="mt-1 block text-sm text-slate-600">Pay cash when your order is delivered.</span>
                  </span>
                </label>
                <label className={`flex cursor-pointer items-center gap-3 rounded-xl border p-4 transition ${paymentMethod === "SSLCOMMERZ" ? "border-emerald-400 bg-emerald-50 ring-2 ring-emerald-100" : "border-slate-200 hover:border-slate-300"}`}>
                  <input type="radio" name="paymentMethod" value="SSLCOMMERZ" checked={paymentMethod === "SSLCOMMERZ"} onChange={() => setPaymentMethod("SSLCOMMERZ")} required className="accent-emerald-600" />
                  <span>
                    <span className="block font-semibold text-slate-900">Pay Online (SSLCommerz)</span>
                    <span className="mt-1 block text-sm text-slate-600">Pay securely using the SSLCommerz payment gateway.</span>
                  </span>
                </label>
              </div>
              {paymentMethod === "COD" && (
                <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                  <Banknote className="h-4 w-4 mr-1 inline" /> Your order will be marked <strong>Pending</strong> and payment collected on delivery.
                </div>
              )}
              {paymentMethod === "SSLCOMMERZ" && (
                <div className="mt-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">
                  <ShieldCheck className="h-4 w-4 mr-1 inline" /> Online payment is processed securely by SSLCommerz. Your cart is cleared after payment is confirmed.
                </div>
              )}
            </fieldset>

            <button type="submit" disabled={!cart.items.length || submitting || pricingLoading || Boolean(pricingError)} className="mt-7 flex w-full items-center justify-center gap-2 rounded-xl bg-emerald-600 px-5 py-3.5 font-bold text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
              {submitting ? <LoaderCircle className="h-5 w-5 animate-spin" /> : paymentMethod === "SSLCOMMERZ" ? <CreditCard className="h-5 w-5" /> : <Banknote className="h-5 w-5" />}
              {submitting ? paymentMethod === "SSLCOMMERZ" ? "Connecting to SSLCommerz..." : "Placing COD order..." : paymentMethod === "SSLCOMMERZ" ? "Pay online with SSLCommerz" : "Place Cash on Delivery Order"}
            </button>
          </form>

          <aside className="h-fit rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-lg font-bold text-slate-900">Order summary</h2>
            <div className="mt-5 space-y-4">
              {cart.items.map((item) => (
                <div key={`${item.product}-${item.productVariant || ""}`} className="flex justify-between gap-4 text-sm">
                  <span className="text-slate-600">{item.name} <span className="text-slate-400">× {item.qty}</span></span>
                  <span className="shrink-0 font-medium text-slate-900">Tk {money(item.lineTotal)}</span>
                </div>
              ))}
              <div className="border-t border-slate-100 pt-4 space-y-3">
                <div className="flex justify-between text-sm text-slate-600">
                  <span>Subtotal</span>
                  <span>Tk {money(cart.subtotal)}</span>
                </div>
                {couponDiscount > 0 && (
                  <div className="flex justify-between text-sm text-rose-600">
                    <span>Coupon discount</span>
                    <span>-Tk {money(couponDiscount)}</span>
                  </div>
                )}
                <div className="flex justify-between text-sm text-slate-600">
                  <span>Shipping</span>
                  <span>Tk {money(shipping)}</span>
                </div>
                <div className="flex justify-between text-sm text-slate-600">
                  <span>{taxLabel}</span>
                  <span>Tk {money(tax)}</span>
                </div>
                <div className="h-px bg-slate-100 my-2" />
                <div className="flex justify-between text-base font-bold text-slate-900">
                  <span>Total ({orderCurrency})</span>
                  <span>Tk {money(grandTotal)}</span>
                </div>
                {exchangeRate !== 1 && (
                  <div className="flex justify-between text-sm text-slate-500">
                    <span>Converted total</span>
                    <span>{money(grandTotal * exchangeRate, orderCurrency)}</span>
                  </div>
                )}
              </div>
              <p className="mt-2 text-xs text-slate-500">Final total and shipping are calculated securely before payment.</p>
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}