import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, Clock3, Phone, RefreshCw, Save, Truck } from "lucide-react";
import API from "../../services/api";

const VIEWS = [
  { id: "needs-action", label: "Needs contact" },
  { id: "scheduled", label: "Scheduled / waiting" },
  { id: "resolved", label: "Resolved history" },
];

const OUTCOMES = [
  { value: "resolved", label: "Reached customer — issue resolved" },
  { value: "no-answer", label: "No answer — try again" },
  { value: "rescheduled", label: "Customer requested another delivery time" },
  { value: "waiting-customer", label: "Waiting for customer information" },
];

const nextDayDateTime = () => {
  const date = new Date(Date.now() + 24 * 60 * 60 * 1000);
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};

const localDateTimeNow = () => {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 16);
};

const formatDate = (value) => {
  if (!value) return "Not scheduled";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "Not scheduled" : date.toLocaleString("en-BD", { dateStyle: "medium", timeStyle: "short" });
};

const getLatestContact = (shipment) => shipment.customerContactLogs?.[shipment.customerContactLogs.length - 1] || null;

export default function DeliveryFollowUp() {
  const [view, setView] = useState("needs-action");
  const [shipments, setShipments] = useState([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [selectedShipment, setSelectedShipment] = useState(null);
  const [outcome, setOutcome] = useState("resolved");
  const [note, setNote] = useState("");
  const [followUpAt, setFollowUpAt] = useState(nextDayDateTime);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await API.get(`/shipments/customer-contact?view=${view}&limit=100`);
      const payload = response.data?.data ?? response.data;
      if (!Array.isArray(payload?.items)) throw new Error("Customer contact queue response was invalid.");
      setShipments(payload.items);
      setTotal(Number(payload.total) || 0);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load delivery follow-ups.");
    } finally {
      setLoading(false);
    }
  }, [view]);

  useEffect(() => {
    load();
  }, [load]);

  const requiresFollowUp = outcome !== "resolved";
  const canSave = useMemo(() => (
    Boolean(note.trim()) &&
    (!requiresFollowUp || (followUpAt && new Date(followUpAt).getTime() > Date.now()))
  ), [note, requiresFollowUp, followUpAt]);

  const openContactForm = (shipment) => {
    setSelectedShipment(shipment);
    setOutcome("resolved");
    setNote("");
    setFollowUpAt(nextDayDateTime());
    setError("");
  };

  const saveContact = async (event) => {
    event.preventDefault();
    if (!selectedShipment || !canSave) return;
    setSaving(true);
    setError("");
    setMessage("");
    try {
      await API.post(`/shipments/${selectedShipment._id}/customer-contact`, {
        outcome,
        note: note.trim(),
        ...(requiresFollowUp ? { nextFollowUpAt: new Date(followUpAt).toISOString() } : {}),
      });
      setMessage(`Contact outcome saved for ${selectedShipment.order?.orderNumber || selectedShipment.shipmentNumber}.`);
      setSelectedShipment(null);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to save the contact outcome.");
    } finally {
      setSaving(false);
    }
  };

  const customerName = (shipment) => shipment.deliveryAddress?.name || shipment.order?.user?.name || "Customer";
  const customerPhone = (shipment) => shipment.deliveryAddress?.phone || shipment.order?.user?.phone || "";

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-6xl">
        <Link to="/staff/dashboard" className="inline-flex items-center text-sm font-medium text-slate-600 hover:text-emerald-600">
          <ArrowLeft className="mr-1 h-4 w-4" /> Back to Dashboard
        </Link>
        <div className="mt-3 mb-5 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Delivery Follow-up</h1>
            <p className="mt-1 text-sm text-slate-600">Call customers about failed delivery attempts, record the result, and schedule the next contact.</p>
          </div>
          <button type="button" onClick={load} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 disabled:opacity-50">
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>

        <div className="mb-5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          Contact the customer by phone yourself. This screen records the call and follow-up plan; it does not send WhatsApp, SMS, or make calls automatically.
        </div>
        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
        {message && <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>}

        <div className="mb-4 flex flex-wrap gap-2">
          {VIEWS.map((item) => (
            <button key={item.id} type="button" aria-pressed={view === item.id} onClick={() => setView(item.id)} className={`rounded-lg px-4 py-2 text-sm font-semibold ${view === item.id ? "bg-emerald-600 text-white" : "border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}>
              {item.label}{view === item.id ? ` (${total})` : ""}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="py-16 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading delivery follow-ups...</p></div>
        ) : !shipments.length ? (
          <div className="rounded-2xl border border-slate-200 bg-white px-5 py-14 text-center">
            <Truck className="mx-auto mb-3 h-8 w-8 text-slate-400" />
            <h2 className="font-semibold text-slate-800">Nothing in this queue</h2>
            <p className="mt-1 text-sm text-slate-500">{view === "needs-action" ? "Failed deliveries needing customer contact will appear here." : "There are no records in this view yet."}</p>
          </div>
        ) : (
          <div className="space-y-4">
            {shipments.map((shipment) => {
              const latest = getLatestContact(shipment);
              const phone = customerPhone(shipment);
              return (
                <article key={shipment._id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
                  <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-semibold text-slate-900">{shipment.order?.orderNumber || shipment.orderNumber || "Order"}</h2>
                        <span className="rounded-full bg-rose-50 px-2.5 py-0.5 text-xs font-bold text-rose-700">{String(shipment.status || "").replace(/-/g, " ")}</span>
                        <span className="text-xs text-slate-500">{shipment.shipmentNumber}</span>
                      </div>
                      <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2">
                        <div>
                          <p className="font-medium text-slate-800">{customerName(shipment)}</p>
                          {phone ? <a href={`tel:${phone}`} className="mt-1 inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline"><Phone className="h-3.5 w-3.5" /> {phone}</a> : <p className="mt-1 text-rose-700">Customer phone is missing</p>}
                          <p className="mt-1 text-xs text-slate-500">{shipment.deliveryAddress?.address || shipment.order?.shippingAddress?.address || "No delivery address"} · {shipment.deliveryAddress?.city || shipment.order?.shippingAddress?.city || ""}</p>
                        </div>
                        <div className="text-slate-600">
                          <p>Courier: <span className="font-medium text-slate-800">{shipment.courierProviderName || "Manual"}</span></p>
                          <p>Tracking: <span className="font-medium text-slate-800">{shipment.trackingNumber || "Not entered"}</span></p>
                          <p>Warehouse: <span className="font-medium text-slate-800">{shipment.warehouse?.name || "—"}</span></p>
                        </div>
                      </div>
                      {shipment.failureReason && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-800"><strong>Courier issue:</strong> {shipment.failureReason}</p>}
                      {latest && (
                        <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-700">
                          <p><strong>Last contact:</strong> {latest.outcome.replace(/-/g, " ")} · {formatDate(latest.contactedAt)}</p>
                          {(latest.contactedBy?.name || latest.contactedByName) && <p className="mt-1 text-xs text-slate-500">Recorded by {latest.contactedBy?.name || latest.contactedByName}</p>}
                          <p className="mt-1">{latest.note}</p>
                          {latest.nextFollowUpAt && <p className="mt-1 inline-flex items-center gap-1 text-xs text-slate-500"><Clock3 className="h-3 w-3" /> Follow up: {formatDate(latest.nextFollowUpAt)}</p>}
                        </div>
                      )}
                    </div>
                    {view !== "resolved" && (
                      <button type="button" onClick={() => openContactForm(shipment)} disabled={!phone} className="inline-flex shrink-0 items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50">
                        <Phone className="h-4 w-4" /> Record customer contact
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {selectedShipment && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 px-4 py-6">
          <form onSubmit={saveContact} className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold text-slate-900">Record customer contact</h2>
            <p className="mt-1 text-sm text-slate-500">{selectedShipment.order?.orderNumber || selectedShipment.shipmentNumber} · {customerName(selectedShipment)}</p>
            <a href={`tel:${customerPhone(selectedShipment)}`} className="mt-3 inline-flex items-center gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm font-semibold text-emerald-700">
              <Phone className="h-4 w-4" /> Call {customerPhone(selectedShipment)}
            </a>
            <label className="mt-4 block text-sm font-medium text-slate-700">
              Call outcome
              <select value={outcome} onChange={(event) => setOutcome(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5">
                {OUTCOMES.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
              </select>
            </label>
            {requiresFollowUp && (
              <label className="mt-4 block text-sm font-medium text-slate-700">
                Next follow-up date and time
                <input type="datetime-local" required min={localDateTimeNow()} value={followUpAt} onChange={(event) => setFollowUpAt(event.target.value)} className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2.5" />
              </label>
            )}
            <label className="mt-4 block text-sm font-medium text-slate-700">
              Contact notes
              <textarea required value={note} onChange={(event) => setNote(event.target.value)} placeholder="What did the customer say? What was agreed?" className="mt-1 min-h-24 w-full rounded-lg border border-slate-300 px-3 py-2.5" />
            </label>
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setSelectedShipment(null)} className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700">Cancel</button>
              <button type="submit" disabled={saving || !canSave} className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                <Save className="h-4 w-4" /> {saving ? "Saving..." : "Save contact"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
