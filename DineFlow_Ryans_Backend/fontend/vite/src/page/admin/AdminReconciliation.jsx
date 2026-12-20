import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, RefreshCw, AlertTriangle, CheckCircle2, ShieldCheck } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";

/**
 * INVENTORY RECONCILIATION (Stage B / B9) — read-only.
 * Proves Product.stock equals SUM(inventory physical - in-transit) and that
 * reserved quantities match open reservations.
 */
export default function AdminReconciliation() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const { data } = await API.get("/inventory/reconciliation");
      setReport(data.data || null);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load reconciliation report");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!userInfo) {
      navigate("/login");
      return;
    }
    load();
  }, [userInfo, navigate, load]);

  const Section = ({ title, rows, columns }) => {
    const safeRows = Array.isArray(rows) ? rows : [];
    return (
      <div className="rounded-2xl border border-slate-200 bg-white shadow-sm mb-6 overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900">{title}</h2>
          <span className="text-xs font-semibold text-slate-500">{safeRows.length} issue(s)</span>
        </div>
        {safeRows.length === 0 ? (
          <p className="px-5 py-4 text-sm text-emerald-700">OK — nothing to report.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-100">
                  {columns.map((c) => (
                    <th key={c} className="px-5 py-2 text-xs font-semibold uppercase tracking-wider text-slate-500">{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {safeRows.slice(0, 100).map((row, i) => (
                  <tr key={i}>
                    {Object.entries(row || {}).filter(([k]) => k !== "_id" && k !== "productId" && k !== "inventoryId" && k !== "movementId").map(([k, v], j) => (
                      <td key={j} className="px-5 py-2 text-slate-700">
                        {v && typeof v === "object" ? JSON.stringify(v) : String(v ?? "—")}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <Link to="/admin/inventory" className="text-sm font-medium text-slate-600 hover:text-emerald-600 inline-flex items-center">
          <ArrowLeft className="h-4 w-4 mr-1" /> Back to Inventory
        </Link>
        <div className="mt-2 mb-6 flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold text-slate-900">Inventory Reconciliation</h1>
            <p className="mt-1 text-sm text-slate-500">
              Read-only. Inventory (per product, variant and warehouse) is the single source of truth; Product.stock is derived from it.
            </p>
          </div>
          <button onClick={load} className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50">
            <RefreshCw className={`h-4 w-4 inline ${loading ? "animate-spin" : ""}`} /> Refresh
          </button>
        </div>

        {error && (
          <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            <AlertTriangle className="h-4 w-4 inline mr-1" /> {error}
          </div>
        )}

        {loading && (
          <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center">
            <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
            <p className="text-sm text-slate-600">Checking inventory consistency...</p>
          </div>
        )}

        {!loading && report && (
          <>
            <div className={`mb-6 rounded-2xl border p-4 ${report.healthy ? "border-emerald-200 bg-emerald-50" : "border-amber-200 bg-amber-50"}`}>
              <div className="flex items-start gap-3">
                {report.healthy ? <CheckCircle2 className="h-5 w-5 text-emerald-600 mt-0.5" /> : <AlertTriangle className="h-5 w-5 text-amber-600 mt-0.5" />}
                <div>
                  <p className="font-bold text-slate-900">{report.healthy ? "Inventory is consistent" : `${report.issueCount} issue(s) found`}</p>
                  <p className="text-sm text-slate-600">
                    {report.totals?.products || 0} products · {report.totals?.inventoryRows || 0} inventory rows · physical {report.totals?.physical || 0} · reserved {report.totals?.reserved || 0} · in transit {report.totals?.inTransit || 0}
                  </p>
                  <p className="text-xs text-slate-500 mt-1"><ShieldCheck className="h-3 w-3 inline" /> Generated {report.generatedAt ? new Date(report.generatedAt).toLocaleString("en-BD") : "—"} — no data is modified by this report.</p>
                </div>
              </div>
            </div>

            <Section title="Product.stock vs derived inventory" rows={report.productStockMismatches} columns={["Name", "SKU", "Product.stock", "Derived", "Difference"]} />
            <Section title="Negative stock counters" rows={report.negativeStock} columns={["Name", "Physical", "Reserved", "In transit"]} />
            <Section title="Reserved quantity mismatches" rows={report.reservedMismatches} columns={["Product", "Warehouse", "Reserved", "Open reservations", "Difference"]} />
            <Section title="Orphan reservations" rows={report.orphanReservations} columns={["Product", "Warehouse", "Quantity"]} />
            <Section title="Stock movement chain gaps (previous + changed ≠ new)" rows={report.movementChainGaps} columns={["Product", "Warehouse", "Operation", "Previous", "Changed", "New"]} />
          </>
        )}
      </div>
    </div>
  );
}
