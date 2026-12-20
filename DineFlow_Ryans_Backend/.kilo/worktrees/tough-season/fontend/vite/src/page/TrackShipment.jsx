import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, RefreshCw, AlertTriangle } from "lucide-react";
import API from "../services/api";
import { useAuth } from "../context/AuthContext";
import { money } from "./admin/utils.js";

const STATUS_MAP = {
  booked: "bg-slate-100 text-slate-600",
  "picked-up": "bg-cyan-100 text-cyan-700",
  "in-transit": "bg-blue-100 text-blue-700",
  "out-for-delivery": "bg-purple-100 text-purple-700",
  delivered: "bg-emerald-100 text-emerald-700",
  "failed-delivery": "bg-rose-100 text-rose-700",
  cancelled: "bg-slate-100 text-slate-600",
  returned: "bg-rose-100 text-rose-700",
};

const STATUS_LABELS = {
  booked: "Booked",
  "picked-up": "Picked up",
  "in-transit": "In Transit",
  "out-for-delivery": "Out for Delivery",
  delivered: "Delivered",
  "failed-delivery": "Failed Delivery",
  cancelled: "Cancelled",
  returned: "Returned",
};

export default function TrackShipment() {
  const { trackingNumber } = useParams();
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [shipment, setShipment] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!trackingNumber) return;
    setLoading(true);
    setError("");
    try {
      const { data } = await API.get(`/track/${trackingNumber}`);
      setShipment(data.data || data);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Shipment not found");
    } finally {
      setLoading(false);
    }
  }, [trackingNumber]);

  useEffect(() => {
    load();
  }, [load]);

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-xl text-center">
          <RefreshCw className="mx-auto mb-4 h-8 w-8 animate-spin text-emerald-600" />
          <h1 className="text-2xl font-bold text-slate-900">Tracking Shipment</h1>
          <p className="text-slate-600">Please wait while we locate your shipment...</p>
        </div>
      </div>
    );
  }

  if (error || !shipment) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-20 sm:px-6 lg:px-8">
        <div className="mx-auto max-w-xl text-center">
          <AlertTriangle className="mx-auto mb-4 h-12 w-12 text-rose-400" />
          <h1 className="text-2xl font-bold text-slate-900">Shipment Not Found</h1>
          <p className="text-slate-600">{error || "No shipment found with this tracking number."}</p>
          <Link to="/" className="mt-6 inline-flex rounded-xl bg-emerald-600 px-5 py-3 font-semibold text-white transition hover:bg-emerald-700">
            <ArrowLeft className="h-4 w-4 mr-2" /> Back to Home
          </Link>
        </div>
      </div>
    );
  }

  const isDelivered = shipment.status === "delivered";
  const hasCOD = shipment.codAmountExpected > 0;

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-3xl">
        <Link to="/" className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-emerald-700">
          <ArrowLeft className="h-4 w-4" /> Home
        </Link>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-emerald-700">Shipment Tracking</p>
              <h1 className="mt-1 text-xl font-bold text-slate-900">Shipment {shipment.shipmentNumber}</h1>
            </div>
            <span className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold ${STATUS_MAP[shipment.status] || "bg-slate-100 text-slate-600"}`}>
              {STATUS_LABELS[shipment.status] || shipment.status}
            </span>
          </div>

          <div className="p-6">
            {/* Order Info */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 mb-6">
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-3">Order</h3>
                <p className="text-sm font-medium text-slate-900">{shipment.orderNumber}</p>
                <p className="mt-1 text-sm text-slate-600">
                  {shipment.order?.paymentMethod} · ৳ {money(shipment.order?.total || 0)}
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-3">Courier</h3>
                <p className="text-sm font-medium text-slate-900">{shipment.courierProviderName || "Manual Courier"}</p>
                {shipment.trackingNumber && (
                  <p className="mt-1 text-sm text-slate-600 font-mono">Track: {shipment.trackingNumber}</p>
                )}
              </div>
            </div>

            {/* COD Info */}
            {hasCOD && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 mb-6">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-amber-700 mb-3">Cash on Delivery</h3>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <p className="text-xs text-slate-500">Amount Expected</p>
                    <p className="text-sm font-medium text-slate-900">৳ {money(shipment.codAmountExpected || 0)}</p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Amount Collected</p>
                    <p className={`text-sm font-medium ${shipment.codAmountCollected >= shipment.codAmountExpected ? "text-emerald-700" : "text-rose-700"}`}>
                      ৳ {money(shipment.codAmountCollected || 0)}
                    </p>
                  </div>
                </div>
                <p className="mt-2 text-xs text-slate-600">
                  Settlement: {shipment.codSettlementStatus?.replace(/-/g, " ") || "Pending"}
                </p>
              </div>
            )}

            {/* Delivery Address */}
            <div className="rounded-xl border border-slate-200 bg-white p-4 mb-6">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-3">Delivery Address</h3>
              <p className="text-sm text-slate-700">{shipment.deliveryAddress?.name || "—"}</p>
              <p className="mt-1 text-sm text-slate-700">
                {shipment.deliveryAddress?.address}, {shipment.deliveryAddress?.district}, {shipment.deliveryAddress?.division}
              </p>
              <p className="mt-1 text-sm text-slate-700">{shipment.deliveryAddress?.phone || "—"}</p>
            </div>

            {/* Delivery Attempts */}
            {shipment.deliveryAttempts && shipment.deliveryAttempts.length > 0 && (
              <div className="mb-6">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-3">Delivery History</h3>
                <div className="space-y-3">
                  {shipment.deliveryAttempts.map((attempt, idx) => (
                    <div key={idx} className="flex items-start gap-3">
                      <div className="w-8 h-8 rounded-full flex items-center justify-center text-xs font-bold">
                        {attempt.status === "delivered" ? (
                          <span className="text-emerald-600 bg-emerald-100">✓</span>
                        ) : attempt.status === "failed" ? (
                          <span className="text-rose-600 bg-rose-100">✗</span>
                        ) : (
                          <span className="text-slate-600 bg-slate-100">•</span>
                        )}
                      </div>
                      <div className="text-sm">
                        <p className="text-slate-900 font-medium">
                          {attempt.status.charAt(0).toUpperCase() + attempt.status.slice(1)}
                          {attempt.location && ` · ${attempt.location}`}
                        </p>
                        <p className="text-xs text-slate-500">
                          {new Date(attempt.attemptedAt).toLocaleString()} · {attempt.recordedByName || "System"}
                        </p>
                        {attempt.note && <p className="mt-1 text-xs text-slate-600">{attempt.note}</p>}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Status Timeline */}
            <div className="rounded-xl border border-slate-200 bg-white p-6">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 mb-4">Status Timeline</h3>
              <div className="relative">
                <div className="absolute left-3 top-4 bottom-4 w-0.5 bg-slate-200" />
                {[
                  { status: "booked", label: "Booked", time: shipment.createdAt },
                  { status: "picked-up", label: "Picked up", time: shipment.updatedAt },
                  { status: "in-transit", label: "In Transit", time: shipment.updatedAt },
                  { status: "out-for-delivery", label: "Out for Delivery", time: shipment.updatedAt },
                  { status: "delivered", label: "Delivered", time: shipment.deliveredAt },
                  { status: "failed-delivery", label: "Failed Delivery", time: shipment.failedAt },
                ].map((step, idx) => {
                  const isActive = shipment.status === step.status;
                  const isCompleted = ["booked", "picked-up", "in-transit", "out-for-delivery", "delivered", "failed-delivery"].indexOf(shipment.status) >=
                    ["booked", "picked-up", "in-transit", "out-for-delivery", "delivered", "failed-delivery"].indexOf(step.status);
                  return (
                    <div key={step.status} className="flex items-start gap-3 mb-4">
                      <div className="relative z-10 w-8 h-8 rounded-full flex items-center justify-center">
                        {isActive ? (
                          <span className="text-white bg-emerald-600 border-2 border-white">{step.label.charAt(0)}</span>
                        ) : isCompleted ? (
                          <span className="text-emerald-600 bg-emerald-100 border-2 border-emerald-600">{step.label.charAt(0)}</span>
                        ) : (
                          <span className="text-slate-400 bg-slate-100 border-2 border-slate-200">{step.label.charAt(0)}</span>
                        )}
                      </div>
                      <div className="text-sm">
                        <p className={`font-medium ${isActive ? "text-emerald-700" : "text-slate-900"}`}>
                          {step.label}
                          {isActive && " (current)"}
                        </p>
                        <p className="text-xs text-slate-500">
                          {step.time ? new Date(step.time).toLocaleString() : "—"}
                        </p>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        <div className="mt-6 flex gap-3">
          <button
            onClick={() => {
              if (navigator.clipboard) {
                navigator.clipboard.writeText(window.location.href);
              }
            }}
            className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 transition"
          >
            Copy Tracking Link
          </button>
          <Link to="/" className="flex-1 rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white text-center hover:bg-emerald-700">
            Back to Home
          </Link>
        </div>
      </div>
    </div>
  );
}
