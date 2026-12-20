import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, RefreshCw } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "./utils.js";

export default function AdminCustomers() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [customers, setCustomers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState({ search: "" });
  const [busy, setBusy] = useState({});
  const [specialInstructions, setSpecialInstructions] = useState(new Map());
  const [addressEditId, setAddressEditId] = useState(null);
  const [addressForm, setAddressForm] = useState({});

  const setInstruction = (customerId, value) => {
    setSpecialInstructions((prev) => {
      const next = new Map(prev);
      next.set(customerId, value);
      return next;
    });
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter.search) params.set("search", filter.search);
      const { data } = await API.get(`/customers?${params}`);
      const payload = data?.data ?? data;
      const items = Array.isArray(payload)
        ? payload
        : Array.isArray(payload?.items)
          ? payload.items
          : Array.isArray(payload?.data)
            ? payload.data
            : [];
      setCustomers(items);
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load customers");
    } finally {
      setLoading(false);
    }
  }, [filter.search, userInfo]);

  useEffect(() => {
    const role = String(userInfo?.role || "").toLowerCase();
    if (!userInfo || role === "user" || role === "customer") {
      navigate(role === "user" || role === "customer" ? "/" : "/login");
      return;
    }
    load();
  }, [userInfo, navigate, load]);

  const completeOrderFollowUp = async (customer) => {
    if (!customer.latestOrderId || customer.latestOrderFollowUpStatus === "completed") return;
    const customerId = customer._id;
    const key = `follow-${customerId}`;
    setBusy((prev) => ({ ...prev, [key]: true }));
    try {
      await API.patch(`/orders/${customer.latestOrderId}/follow-up/complete`, {
        description: specialInstructions.get(customerId)?.trim() || "",
      });
      setInstruction(customerId, "");
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to record follow-up");
    } finally {
      setBusy((prev) => ({ ...prev, [key]: false }));
    }
  };

  const toggleBlock = async (id) => {
    const key = String(id);
    setBusy({ ...busy, [key]: true });
    try {
      await API.patch(`/customers/${id}/toggle-block`);
      await load();
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to update customer status");
    } finally {
      setBusy({ ...busy, [key]: false });
    }
  };

  const isEditingAddress = (id) => addressEditId === id;

  const startAddressEdit = (customer) => {
    setAddressEditId(customer._id);
    setAddressForm({
      label: customer.address?.label || "Home",
      name: customer.address?.name || "",
      phone: customer.address?.phone || customer.phone || "",
      address: customer.address?.address || "",
      division: customer.address?.division || "",
      district: customer.address?.district || "",
      city: customer.address?.city || "",
      area: customer.address?.area || "",
    });
  };

  const cancelAddressEdit = () => {
    setAddressEditId(null);
    setAddressForm({});
  };

  const saveAddress = async (id) => {
    const key = `addr-${id}`;
    setBusy({ ...busy, [key]: true });
    try {
      await API.patch(`/customers/${id}/address`, addressForm);
      await load();
      setAddressEditId(null);
      setAddressForm({});
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to update address");
    } finally {
      setBusy({ ...busy, [key]: false });
    }
  };

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading customers...</p></div>;
  }

  const role = String(userInfo?.role || "").toLowerCase();
  const isSalesRep = role === "sales-representative";

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Customer Management</h1>
          </div>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}

        <div className="mb-6">
          <input className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm w-full sm:w-96 outline-none focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100" placeholder="Search customers..." value={filter.search} onChange={(e) => setFilter((prev) => ({ ...prev, search: e.target.value }))} />
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-x-auto">
          <table className="w-full min-w-[1200px] text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Name</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Email</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Phone</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">District</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Address</th>
                <th className="px-5 py-3 text-right font-semibold text-slate-500">Total Spent</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Orders</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Follow-up</th>
                <th className="min-w-[260px] px-5 py-3 text-slate-500 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {customers.length === 0 ? (
                <tr><td colSpan={9} className="px-5 py-10 text-center text-slate-500">No customers found.</td></tr>
              ) : (
                customers.map((c) => {
                  const hasOrder = Boolean(c.latestOrderId);
                  const completed = hasOrder && c.latestOrderFollowUpStatus === "completed";
                  const hasPendingFollowUp = hasOrder && !completed;
                  return (
                    <tr key={c._id} className="group hover:bg-slate-50">
                      <td className="px-5 py-3 font-medium text-slate-900">{c.name || "—"}</td>
                      <td className="px-5 py-3 text-slate-600">{c.email || "—"}</td>
                      <td className="px-5 py-3 text-slate-600">{c.phone || "—"}</td>
                      <td className="px-5 py-3 text-slate-600 text-sm">{c.address?.district || "—"}</td>
                      <td className="px-5 py-3 text-slate-600 text-sm">
                        {isEditingAddress(c._id) ? (
                          <div className="flex flex-col gap-2">
                            <input
                              value={addressForm.address}
                              onChange={(e) => setAddressForm((prev) => ({ ...prev, address: e.target.value }))}
                              placeholder="Street address"
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                            />
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                value={addressForm.city}
                                onChange={(e) => setAddressForm((prev) => ({ ...prev, city: e.target.value }))}
                                placeholder="City"
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                              />
                              <input
                                value={addressForm.district}
                                onChange={(e) => setAddressForm((prev) => ({ ...prev, district: e.target.value }))}
                                placeholder="District"
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                              />
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <input
                                value={addressForm.division}
                                onChange={(e) => setAddressForm((prev) => ({ ...prev, division: e.target.value }))}
                                placeholder="Division"
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                              />
                              <input
                                value={addressForm.area}
                                onChange={(e) => setAddressForm((prev) => ({ ...prev, area: e.target.value }))}
                                placeholder="Area"
                                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                              />
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => saveAddress(c._id)}
                                disabled={Boolean(busy[`addr-${c._id}`])}
                                className="rounded-lg px-2.5 py-1.5 text-xs font-bold bg-emerald-600 text-white disabled:opacity-60 disabled:cursor-not-allowed"
                              >
                                Save
                              </button>
                              <button
                                onClick={cancelAddressEdit}
                                className="rounded-lg px-2.5 py-1.5 text-xs font-bold text-slate-600 border border-slate-300 hover:bg-slate-50"
                              >
                                Cancel
                              </button>
                            </div>
                          </div>
                        ) : c.address ? (
                          <div className="flex flex-col gap-1.5">
                            {c.address.address && (
                              <span className="text-xs font-medium text-slate-600 leading-none">{c.address.address}</span>
                            )}
                            <div className="flex items-center gap-2">
                              {c.address.district && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-100">
                                  {c.address.district}
                                </span>
                              )}
                              {c.address.division && (
                                <span className="inline-flex items-center gap-1 rounded-full bg-slate-50 px-2 py-0.5 text-xs font-bold text-slate-600 border border-slate-200">
                                  {c.address.division}
                                </span>
                              )}
                              <button
                                onClick={(e) => { e.stopPropagation(); startAddressEdit(c); }}
                                className="ml-auto text-xs font-medium text-emerald-600 hover:text-emerald-700 hover:underline"
                              >
                                Edit
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            onClick={() => startAddressEdit(c)}
                            className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-bold text-emerald-700 border border-emerald-100 hover:bg-emerald-100"
                          >
                            Add address
                          </button>
                        )}
                      </td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">৳ {money(c.totalSpending || 0)}</td>
                      <td className="px-5 py-3 text-slate-600">{c.orderCount || 0}</td>
                      <td className="px-5 py-3">
                        {hasPendingFollowUp ? (
                          <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold bg-amber-50 text-amber-700">
                            Pending Follow-up
                          </span>
                        ) : completed ? (
                          <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold bg-emerald-50 text-emerald-700">
                            Followed Up
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold bg-slate-50 text-slate-400">
                            —
                          </span>
                        )}
                      </td>
                      <td className="min-w-[260px] px-5 py-3">
                        {isSalesRep ? (
                          !hasOrder ? (
                            <span className="text-xs text-slate-400">No order</span>
                          ) : completed ? (
                            <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold bg-slate-100 text-slate-500">
                              Followed
                            </span>
                          ) : (
                            <div className="flex flex-col gap-1.5">
                              <textarea
                                rows={3}
                                placeholder="Customer special instructions..."
                                value={specialInstructions.get(c._id) || ""}
                                onChange={(e) => setInstruction(c._id, e.target.value)}
                                className="w-full resize-y rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-sm text-slate-900 outline-none focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500"
                              />
                              <button
                                onClick={() => completeOrderFollowUp(c)}
                                disabled={Boolean(busy[`follow-${c._id}`])}
                                className="inline-flex items-center justify-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-100 hover:bg-emerald-100 hover:text-emerald-800 transition disabled:bg-slate-100 disabled:text-slate-400 disabled:border-transparent disabled:cursor-not-allowed"
                              >
                                Follow
                              </button>
                            </div>
                          )
                        ) : (
                          <button
                            onClick={() => toggleBlock(c._id)}
                            disabled={Boolean(busy[String(c._id)])}
                            className="text-xs font-medium text-emerald-600 hover:underline disabled:opacity-50"
                          >
                            {c.isBlocked ? "Activate" : "Block"}
                          </button>
                        )}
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
