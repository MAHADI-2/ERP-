import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, RefreshCw, Banknote } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "./utils.js";

const createPaymentForm = () => ({
  supplier: "",
  amount: "",
  paymentDate: new Date().toISOString().split("T")[0],
  paymentMethod: "bank-transfer",
  referenceNumber: "",
  notes: "",
  purchaseOrder: "",
});

export default function AdminSupplierPayments() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const formRef = useRef(null);
  const [payments, setPayments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [filter, setFilter] = useState({ search: "", from: "", to: "" });
  const [form, setForm] = useState(createPaymentForm);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter.search) params.set("search", filter.search);
      if (filter.from) params.set("from", filter.from);
      if (filter.to) params.set("to", filter.to);
      const { data } = await API.get(`/supplier-payments?${params}`);
      setPayments(Array.isArray(data.data?.items) ? data.data.items : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load supplier payments");
    } finally {
      setLoading(false);
    }
  }, [filter.search, filter.from, filter.to]);

  useEffect(() => {
    if (!userInfo) {
      navigate("/login");
      return;
    }
    load();
  }, [userInfo, navigate, load]);

  const record = async (payload) => {
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      await API.post("/supplier-payments", payload);
      setForm(createPaymentForm());
      setSuccess("Supplier payment recorded.");
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to record payment");
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading supplier payments...</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/staff/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Workspace
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Supplier Payments</h1>
            <p className="mt-1 text-sm text-slate-500">Record and track payments to suppliers.</p>
          </div>
          <button type="button" onClick={() => formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 flex items-center gap-2">
            <Banknote className="h-4 w-4" /> Record Payment
          </button>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
        {success && <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{success}</div>}

        <div className="grid gap-4 sm:grid-cols-3 mb-6">
          <input className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" placeholder="Search supplier, PO..." value={filter.search} onChange={(e) => setFilter((prev) => ({ ...prev, search: e.target.value }))} />
          <input type="date" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" value={filter.from} onChange={(e) => setFilter((prev) => ({ ...prev, from: e.target.value }))} />
          <input type="date" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" value={filter.to} onChange={(e) => setFilter((prev) => ({ ...prev, to: e.target.value }))} />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Payment #</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Supplier</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Amount</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-center">Date</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Method</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Recorded By</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {payments.length === 0 ? (
                <tr><td colSpan={6} className="px-5 py-10 text-center text-slate-500">No supplier payments found.</td></tr>
              ) : (
                payments.map((p) => (
                  <tr key={p._id} className="group hover:bg-slate-50">
                    <td className="px-5 py-3 font-medium text-slate-900">{p.paymentNumber}</td>
                    <td className="px-5 py-3 text-slate-600">{p.supplierName || "—"}</td>
                    <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {money(p.amount || 0)}</td>
                    <td className="px-5 py-3 text-center text-slate-600">{p.paymentDate ? new Date(p.paymentDate).toLocaleDateString() : "—"}</td>
                    <td className="px-5 py-3 text-slate-600 capitalize">{p.paymentMethod || "—"}</td>
                    <td className="px-5 py-3 text-slate-600">{p.recordedByName || "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Simple payment recording form */}
        <div ref={formRef} className="mt-8 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900 mb-4">Record New Supplier Payment</h2>
          <form onSubmit={(e) => { e.preventDefault(); record({ ...form, supplier: form.supplier.trim(), amount: Number(form.amount), purchaseOrder: form.purchaseOrder.trim() || undefined }); }} className="grid gap-4 sm:grid-cols-4">
            <div className="col-span-full sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Supplier</label>
              <input id="supplierId" required value={form.supplier} onChange={(e) => setForm((current) => ({ ...current, supplier: e.target.value }))} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" placeholder="Supplier ID" />
            </div>
            <div className="sm:col-span-1">
              <label className="block text-sm font-medium text-slate-700 mb-1">Amount (৳)</label>
              <input id="amount" required min="0.01" step="0.01" type="number" value={form.amount} onChange={(e) => setForm((current) => ({ ...current, amount: e.target.value }))} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" />
            </div>
            <div className="sm:col-span-1">
              <label className="block text-sm font-medium text-slate-700 mb-1">Date</label>
              <input id="paymentDate" required type="date" value={form.paymentDate} onChange={(e) => setForm((current) => ({ ...current, paymentDate: e.target.value }))} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" />
            </div>
            <div className="col-span-full sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Payment Method</label>
              <select id="paymentMethod" value={form.paymentMethod} onChange={(e) => setForm((current) => ({ ...current, paymentMethod: e.target.value }))} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500">
                <option value="bank-transfer">Bank Transfer</option>
                <option value="cash">Cash</option>
                <option value="mobile-banking">Mobile Banking</option>
                <option value="check">Check</option>
                <option value="other">Other</option>
              </select>
            </div>
            <div className="col-span-full sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Reference Number</label>
              <input id="referenceNumber" value={form.referenceNumber} onChange={(e) => setForm((current) => ({ ...current, referenceNumber: e.target.value }))} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" placeholder="Transaction reference" />
            </div>
            <div className="col-span-full">
              <label className="block text-sm font-medium text-slate-700 mb-1">Notes</label>
              <textarea id="notes" rows="2" value={form.notes} onChange={(e) => setForm((current) => ({ ...current, notes: e.target.value }))} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" placeholder="Optional notes" />
            </div>
            <div className="col-span-full sm:col-span-2">
              <label className="block text-sm font-medium text-slate-700 mb-1">Purchase Order</label>
              <input id="purchaseOrderId" value={form.purchaseOrder} onChange={(e) => setForm((current) => ({ ...current, purchaseOrder: e.target.value }))} className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" placeholder="Purchase order ID (optional)" />
            </div>
            <div className="col-span-full sm:col-span-2">
              <button type="submit" disabled={submitting} className="w-full rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60">{submitting ? "Recording..." : "Record Payment"}</button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
