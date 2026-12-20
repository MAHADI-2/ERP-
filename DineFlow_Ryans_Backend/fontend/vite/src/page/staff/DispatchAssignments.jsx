import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowLeft, RefreshCw, Truck } from "lucide-react";
import API from "../../services/api";

export default function DispatchAssignments() {
  const [shipments, setShipments] = useState([]);
  const [coordinators, setCoordinators] = useState([]);
  const [coordinatorByShipment, setCoordinatorByShipment] = useState({});
  const [loading, setLoading] = useState(true);
  const [busyShipmentId, setBusyShipmentId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const response = await API.get("/staff/dashboard");
      const data = response.data?.data ?? response.data;
      const controlTower = data?.controlTower;
      if (!Array.isArray(controlTower?.shipmentsToDispatch) || !Array.isArray(controlTower?.coordinators)) {
        throw new Error("Dispatch assignment data is unavailable.");
      }
      setShipments(controlTower.shipmentsToDispatch);
      setCoordinators(controlTower.coordinators);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load dispatch assignments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const assignCoordinator = async (shipmentId) => {
    const coordinatorId = coordinatorByShipment[shipmentId];
    if (!coordinatorId) return;
    setBusyShipmentId(shipmentId);
    setError("");
    setMessage("");
    try {
      await API.post(`/staff/operations/shipments/${shipmentId}/assign-coordinator`, { coordinatorId });
      setShipments((current) => current.filter((shipment) => String(shipment._id) !== String(shipmentId)));
      setCoordinatorByShipment((current) => {
        const next = { ...current };
        delete next[shipmentId];
        return next;
      });
      setMessage("Dispatch work assigned. The coordinator will find it in My Work.");
    } catch (err) {
      setError(err.response?.data?.message || "Unable to assign this shipment.");
    } finally {
      setBusyShipmentId("");
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-5xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading dispatch assignments...</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-5xl">
        <Link to="/staff/dashboard" className="inline-flex items-center text-sm font-medium text-slate-600 hover:text-emerald-600">
          <ArrowLeft className="mr-1 h-4 w-4" /> Back to Dashboard
        </Link>
        <div className="mt-3 mb-6">
          <h1 className="text-2xl font-bold text-slate-900">Dispatch Assignment</h1>
          <p className="mt-1 text-sm text-slate-600">Assign each packed shipment to a Delivery Coordinator for courier handoff and tracking.</p>
        </div>

        <div className="mb-5 rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-800">
          Warehouse Manager creates the shipment. Operations Manager assigns the dispatch work. The courier company assigns its own rider.
        </div>
        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
        {message && <div role="status" className="mb-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-700">{message}</div>}

        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <div className="mb-4 flex items-center justify-between gap-3">
            <h2 className="font-semibold text-slate-900">Shipments awaiting coordinator</h2>
            <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">{shipments.length} waiting</span>
          </div>
          {!shipments.length ? (
            <p className="py-8 text-center text-sm text-slate-500">No unassigned shipments. New packed shipments will appear here.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {shipments.map((shipment) => (
                <li key={shipment._id} className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
                  <div className="flex min-w-0 items-start gap-3">
                    <span className="rounded-lg bg-emerald-50 p-2 text-emerald-700"><Truck className="h-5 w-5" /></span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-slate-900">{shipment.shipmentNumber}</p>
                      <p className="text-sm text-slate-600">{shipment.order?.orderNumber || "Order"} · {shipment.warehouse?.name || "Warehouse"}</p>
                      <p className="text-xs text-slate-500">
                        Courier: {shipment.courierProviderName || "Manual"} · {shipment.trackingNumber ? `Tracking: ${shipment.trackingNumber}` : "Tracking not entered"} · Status: {shipment.status || "booked"}
                      </p>
                    </div>
                  </div>
                  <div className="flex gap-2 sm:min-w-[22rem]">
                    <select
                      aria-label={`Coordinator for ${shipment.shipmentNumber}`}
                      value={coordinatorByShipment[shipment._id] || ""}
                      onChange={(event) => setCoordinatorByShipment((current) => ({ ...current, [shipment._id]: event.target.value }))}
                      className="min-w-0 flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
                      disabled={!coordinators.length}
                    >
                      <option value="">Select coordinator</option>
                      {coordinators.map((coordinator) => (
                        <option key={coordinator._id} value={coordinator._id}>{coordinator.name}</option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={busyShipmentId === shipment._id || !coordinatorByShipment[shipment._id]}
                      onClick={() => assignCoordinator(shipment._id)}
                      className="rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {busyShipmentId === shipment._id ? "Assigning..." : "Assign"}
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
          {!coordinators.length && shipments.length > 0 && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">No active Delivery Coordinators are available in your assigned scope.</p>
          )}
        </section>
      </div>
    </div>
  );
}
