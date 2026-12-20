import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowLeft, RefreshCw, AlertTriangle } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import { money } from "./utils.js";
import {
  getAvailableInventoryStock,
  getInventoryItemsFromResponse,
} from "./inventoryUtils.js";

export default function AdminInventory() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [filter, setFilter] = useState({ search: "", warehouse: "", lowStock: false, product: "" });
  const [barcode, setBarcode] = useState("");
  const [scanMessage, setScanMessage] = useState("");

  const loadInventory = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams();
      if (filter.search) params.set("search", filter.search);
      if (filter.warehouse) params.set("warehouse", filter.warehouse);
      if (filter.product) params.set("product", filter.product);
      if (filter.lowStock) params.set("lowStock", "true");
      params.set("limit", "100");
      const { data } = await API.get(`/inventory?${params}`);
      setItems(getInventoryItemsFromResponse(data));
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Unable to load inventory");
    } finally {
      setLoading(false);
    }
  }, [filter.search, filter.warehouse, filter.lowStock, filter.product]);

  const lookupBarcode = async (event) => {
    event.preventDefault();
    const scanned = barcode.trim();
    if (!scanned) return;
    setBarcode("");
    setScanMessage("");
    try {
      const { data } = await API.get(`/products/barcode-lookup?value=${encodeURIComponent(scanned)}`);
      if (!data.data?.found) {
        setScanMessage(`No catalog item matches "${scanned}".`);
        return;
      }
      setFilter((current) => ({ ...current, product: String(data.data.product._id) }));
      setScanMessage(`Showing inventory for ${data.data.item.name || data.data.product.name}.`);
    } catch (err) {
      setScanMessage(err.response?.data?.message || err.message || "Unable to look up this barcode.");
    }
  };

  useEffect(() => {
    const role = String(userInfo?.role || "").toLowerCase();
    if (!userInfo || role === "user" || role === "customer") {
      navigate(role === "user" || role === "customer" ? "/" : "/login");
      return;
    }
    loadInventory();
  }, [userInfo, navigate, loadInventory]);

  const avail = getAvailableInventoryStock;

  if (loading) {
    return <div className="mx-auto max-w-7xl px-4 py-20 text-center"><RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" /><p className="text-slate-600">Loading inventory...</p></div>;
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <Link to="/admin/dashboard" className="text-sm font-medium text-slate-600 hover:text-emerald-600">
              <ArrowLeft className="h-4 w-4 mr-1" /> Back to Dashboard
            </Link>
            <h1 className="mt-1 text-2xl font-bold text-slate-900">Inventory Management</h1>
          </div>
          <div className="flex flex-col sm:flex-row gap-3 w-full sm:w-auto">
            <input
              className="w-full sm:w-64 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none"
              placeholder="Search product..."
              value={filter.search}
              onChange={(e) => setFilter((prev) => ({ ...prev, search: e.target.value }))}
            />
            <button onClick={() => setFilter((prev) => ({ ...prev, lowStock: !prev.lowStock }))} className={`rounded-xl border px-4 py-2.5 text-sm text-slate-700 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-100 outline-none ${filter.lowStock ? "bg-amber-50 border-amber-200 text-amber-800" : "bg-white border-slate-300 text-slate-600"}`}>
              <AlertTriangle className="h-4 w-4 mr-1" /> Low Stock Only
            </button>
          </div>
        </div>

        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">{error}</div>}
        <form onSubmit={lookupBarcode} className="mb-4 flex flex-col gap-2 sm:flex-row">
          <input
            aria-label="Scan inventory barcode"
            className="w-full sm:max-w-md rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-emerald-500"
            placeholder="Scan barcode or enter SKU, then press Enter"
            value={barcode}
            onChange={(event) => setBarcode(event.target.value)}
          />
          <button type="submit" className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700">
            Find scanned item
          </button>
          {filter.product && (
            <button type="button" onClick={() => setFilter((current) => ({ ...current, product: "" }))} className="rounded-xl px-3 py-2 text-sm text-slate-600 underline">
              Clear scanned filter
            </button>
          )}
        </form>
        {scanMessage && <p role="status" className="mb-4 text-sm text-slate-600">{scanMessage}</p>}

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">Product</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">SKU</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Warehouse</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Physical</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Reserved</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Available</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Price</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {items.length === 0 ? (
                <tr><td colSpan={8} className="px-5 py-10 text-center text-slate-500">No inventory records found.</td></tr>
              ) : (
                items.map((inv) => {
                  const p = inv.product || {};
                  const a = avail(inv);
                  const low = a <= (inv.minStockThreshold || 5);
                  return (
                    <tr key={inv._id} className={`group hover:bg-slate-50 ${low ? "bg-amber-50" : ""}`}>
                      <td className="px-5 py-3">
                        <div className="font-semibold text-slate-900">{p.name || "Unknown"}</div>
                        <div className="text-xs text-slate-500">{p.sku || "—"}</div>
                      </td>
                      <td className="px-5 py-3 text-slate-600">{inv.warehouse?.name || inv.warehouse?.code || "—"}</td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">{inv.physicalStock || 0}</td>
                      <td className="px-5 py-3 text-right font-medium text-slate-900">{inv.reservedStock || 0}</td>
                      <td className="px-5 py-3 text-right font-bold">
                        <span className={`text-sm ${low ? "text-rose-700" : "text-emerald-700"}`}>{a}</span>
                      </td>
                      <td className="px-5 py-3 text-right text-slate-600">৳ {money(p.price || 0)}</td>
                      <td className="px-5 py-3">
                        <Link to="/admin/regions" className="text-xs text-emerald-600 hover:underline">Manage</Link>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        {items.some((inv) => Math.max(0, (inv.physicalStock || 0) - (inv.reservedStock || 0)) <= (inv.minStockThreshold || 5)) && (
          <div className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            <AlertTriangle className="h-4 w-4 mr-1 inline" /> Some products are at or below their minimum stock threshold.
          </div>
        )}
      </div>
    </div>
  );
}
