import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, RefreshCw, AlertTriangle } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";

const CLAIM_STATUS_MAP = {
  submitted: "bg-slate-100 text-slate-600",
  "under-review": "bg-blue-100 text-blue-700",
  received: "bg-indigo-100 text-indigo-700",
  "in-repair": "bg-purple-100 text-purple-700",
  replaced: "bg-emerald-100 text-emerald-700",
  repaired: "bg-emerald-100 text-emerald-700",
  rejected: "bg-rose-100 text-rose-700",
  resolved: "bg-slate-100 text-slate-600",
};

const RESOLUTION_MAP = {
  repair: "bg-indigo-100 text-indigo-700",
  replacement: "bg-emerald-100 text-emerald-700",
  rejection: "bg-rose-100 text-rose-700",
};

const STATUS_TRANSITIONS = {
  submitted: ["under-review", "rejected"],
  "under-review": ["received", "rejected"],
  received: ["in-repair", "replaced", "repaired", "rejected"],
  "in-repair": ["repaired", "rejected"],
  replaced: ["resolved"],
  repaired: ["resolved"],
  rejected: ["resolved"],
};

export default function AdminWarrantyClaims() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [warranties, setWarranties] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState({ claimStatus: "", search: "" });
  const [searchValue, setSearchValue] = useState("");
  const [activeClaim, setActiveClaim] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter.claimStatus) params.set("claimStatus", filter.claimStatus);
      if (filter.search) params.set("search", filter.search);
      const { data } = await API.get(`/warranty/admin/all?${params}`);
      setWarranties(Array.isArray(data.data) ? data.data : []);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load warranty claims");
    } finally {
      setLoading(false);
    }
  }, [filter.claimStatus, filter.search]);

  useEffect(() => {
    if (!userInfo) {
      navigate("/login");
      return;
    }
    load();
  }, [userInfo, navigate, load]);

  const canTransition = (from, to) => {
    const valid = STATUS_TRANSITIONS[from];
    return valid && valid.includes(to);
  };

  const updateClaim = async (warrantyId, claimId, status, resolution, adminNote) => {
    try {
      await API.patch(`/warranty/${warrantyId}/claims/${claimId}`, { status, resolution, adminNote, resolvedBy: userInfo._id, resolvedByName: userInfo.name });
      await load();
      setActiveClaim(null);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to update warranty claim");
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading warranty claims...</p></div>;
  }

  const flatClaims = [];
  warranties.forEach((w) => {
    w.claims.forEach((c) => {
      flatClaims.push({ ...c, warrantyId: w._id, warrantyCode: w.warrantyCode, productName: w.productName, customerName: w.user?.name, expiresAt: w.expiresAt, daysLeft: w.daysLeft });
    });
  });

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Warranty Claims</h1>
            <p className="mt-1 text-sm text-slate-500">Review and resolve warranty claims.</p>
          </div>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="grid gap-4 sm:grid-cols-2 mb-6">
          <select className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500" value={filter.claimStatus} onChange={(e) => setFilter((prev) => ({ ...prev, claimStatus: e.target.value }))}>
            <option value="">All Claim Status</option>
            <option value="submitted">Submitted</option>
            <option value="under-review">Under Review</option>
            <option value="received">Received</option>
            <option value="in-repair">In Repair</option>
            <option value="replaced">Replaced</option>
            <option value="repaired">Repaired</option>
            <option value="rejected">Rejected</option>
            <option value="resolved">Resolved</option>
          </select>
          <form onSubmit={(event) => {
            event.preventDefault();
            setFilter((prev) => ({ ...prev, search: searchValue.trim() }));
          }}>
            <input
              autoFocus
              className="w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500"
              placeholder="Scan serial barcode or enter warranty code"
              aria-label="Scan serial barcode or enter warranty code"
              value={searchValue}
              onChange={(event) => setSearchValue(event.target.value)}
            />
          </form>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Warranty Code</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Product</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Customer</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Issue</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Status</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Days Left</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {flatClaims.length === 0 ? (
                <tr><td colSpan={7} className="px-5 py-10 text-center text-slate-500">No warranty claims found.</td></tr>
              ) : (
                flatClaims.map((c) => {
                  const nextStatuses = STATUS_TRANSITIONS[c.status] || [];
                  const expired = c.daysLeft === 0 && c.status !== "resolved";
                  return (
                    <tr key={`${c.warrantyId}-${c.createdAt}`} className={`group hover:bg-slate-50 ${expired ? "bg-rose-50" : ""}`}>
                      <td className="px-5 py-3 font-medium text-slate-900">{c.warrantyCode}</td>
                      <td className="px-5 py-3 text-slate-600">{c.productName || "—"}</td>
                      <td className="px-5 py-3 text-slate-600">{c.customerName || "—"}</td>
                      <td className="px-5 py-3 text-slate-700 truncate max-w-[200px]">{c.issue}</td>
                      <td className="px-5 py-3">
                        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold ${CLAIM_STATUS_MAP[c.status] || "bg-slate-100 text-slate-600"}`}>
                          {c.status.replace(/-/g, " ")}
                        </span>
                        {expired && <span className="ml-1 inline-flex items-center gap-1 rounded bg-rose-100 px-1.5 py-0.5 text-xs text-rose-700"><AlertTriangle className="h-3 w-3" /> Expired</span>}
                      </td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">{c.daysLeft}</td>
                      <td className="px-5 py-3">
                        <div className="flex gap-1">
                          {nextStatuses.includes("rejected") && (
                            <button onClick={() => updateClaim(c.warrantyId, c._id, "rejected", "rejection", "Claim rejected")} className="text-xs text-rose-600 hover:underline font-medium">Reject</button>
                          )}
                          {nextStatuses.includes("under-review") && (
                            <button onClick={() => updateClaim(c.warrantyId, c._id, "under-review", null, "Claim under review")} className="text-xs text-blue-600 hover:underline font-medium">Review</button>
                          )}
                          {nextStatuses.includes("received") && (
                            <button onClick={() => updateClaim(c.warrantyId, c._id, "received", null, "Item received for inspection")} className="text-xs text-indigo-600 hover:underline font-medium">Received</button>
                          )}
                          {nextStatuses.includes("in-repair") && (
                            <button onClick={() => updateClaim(c.warrantyId, c._id, "in-repair", "repair", "Item sent for repair")} className="text-xs text-purple-600 hover:underline font-medium">Repair</button>
                          )}
                          {nextStatuses.includes("replaced") && (
                            <button onClick={() => updateClaim(c.warrantyId, c._id, "replaced", "replacement", "Item replaced")} className="text-xs text-emerald-600 hover:underline font-medium">Replace</button>
                          )}
                          {nextStatuses.includes("repaired") && (
                            <button onClick={() => updateClaim(c.warrantyId, c._id, "repaired", "repair", "Item repaired")} className="text-xs text-emerald-600 hover:underline font-medium">Repaired</button>
                          )}
                          {nextStatuses.includes("resolved") && (
                            <button onClick={() => updateClaim(c.warrantyId, c._id, "resolved", null, "Claim resolved")} className="text-xs text-slate-600 hover:underline font-medium">Resolve</button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
