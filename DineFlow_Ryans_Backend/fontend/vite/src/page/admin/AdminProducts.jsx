import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AlertTriangle, RefreshCw, Plus, X, Save } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";

const PAGE_SIZE = 100;

const emptyProductForm = (barcode = "") => ({
  name: "",
  description: "",
  price: "",
  stock: "",
  image: "",
  imageFiles: [],
  barcode,
  componentType: "",
  ccSlot: "",
  ccType: "",
  socket: "",
  ramType: "",
  formFactor: "",
  supportedSockets: "",
  supportedFormFactors: "",
  wattage: "",
  tdp: "",
  lengthMm: "",
  maxGpuLengthMm: "",
});

export default function AdminProducts() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const scannedBarcode = searchParams.get("barcode") || "";
  const [products, setProducts] = useState([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(0);
  const [missingCostOnly, setMissingCostOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(Boolean(scannedBarcode));
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(() => emptyProductForm(scannedBarcode));

  useEffect(() => {
    if (!userInfo) {
      navigate("/login");
      return;
    }
    const role = String(userInfo.role || "").toLowerCase();
    if (role === "user" || role === "customer") {
      navigate("/");
      return;
    }
    setLoading(true);
    setError("");
    API.get(`/products?page=${page}&limit=${PAGE_SIZE}${missingCostOnly ? "&missingCost=true" : ""}`)
      .then((res) => {
        const data = res.data?.data ?? res.data ?? [];
        const items = Array.isArray(data) ? data : data?.products;
        if (!Array.isArray(items)) throw new Error("The products response has an invalid format.");
        setProducts(items);
        setTotal(Number(data.total) || 0);
        setPages(Number(data.pages) || 0);
      })
      .catch((err) => {
        setError(err.response?.data?.message || err.message || "Unable to load products.");
      })
      .finally(() => setLoading(false));
  }, [userInfo, navigate, page, missingCostOnly]);

  const openAdd = () => setModalOpen(true);
  const closeModal = () => {
    setModalOpen(false);
    setForm(emptyProductForm());
    if (searchParams.has("barcode")) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("barcode");
      setSearchParams(nextParams, { replace: true });
    }
  };

  const handleChange = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));

  const createProduct = async (e) => {
    e.preventDefault();
    setCreating(true);
    setError("");
    try {
      let images = form.image ? [form.image] : [];
      if (form.imageFiles.length) {
        const uploadData = new FormData();
        form.imageFiles.forEach((file) => uploadData.append("images", file));
        const uploadResponse = await API.post("/products/images", uploadData);
        const uploaded = uploadResponse.data?.data;
        if (!Array.isArray(uploaded) || uploaded.length !== form.imageFiles.length) {
          throw new Error("Image upload returned an invalid response.");
        }
        images = [...images, ...uploaded.map((item) => item.url)];
      }
      const payload = {
        name: form.name,
        description: form.description,
        shortDescription: form.description,
        price: Number(form.price) || 0,
        stock: Number(form.stock) || 0,
        ...(form.barcode.trim() ? { barcode: form.barcode.trim() } : {}),
        images,
        status: "published",
        isActive: true,
        componentType: form.componentType || null,
        ccSlot: form.ccSlot || null,
        ccType: form.ccType.trim().toLowerCase(),
        compat: {
          ...(form.socket.trim() ? { socket: form.socket.trim() } : {}),
          ...(form.ramType.trim() ? { ramType: form.ramType.trim() } : {}),
          ...(form.formFactor.trim() ? { formFactor: form.formFactor.trim() } : {}),
          ...(form.supportedSockets.trim() ? { supportedSockets: form.supportedSockets.split(",").map((value) => value.trim()).filter(Boolean) } : {}),
          ...(form.supportedFormFactors.trim() ? { supportedFormFactors: form.supportedFormFactors.split(",").map((value) => value.trim()).filter(Boolean) } : {}),
          ...(form.wattage ? { wattage: Number(form.wattage) } : {}),
          ...(form.tdp ? { tdp: Number(form.tdp) } : {}),
          ...(form.lengthMm ? { lengthMm: Number(form.lengthMm) } : {}),
          ...(form.maxGpuLengthMm ? { maxGpuLengthMm: Number(form.maxGpuLengthMm) } : {}),
        },
      };
      const res = await API.post("/products", payload);
      closeModal();
      const created = res.data?.data || res.data;
      if (created) {
        setTotal((current) => current + 1);
        setPages((current) => Math.max(current, Math.ceil((total + 1) / PAGE_SIZE)));
        if (page === 1) setProducts((current) => [created, ...current].slice(0, PAGE_SIZE));
        else setPage(1);
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || "Failed to create product.");
    } finally {
      setCreating(false);
    }
  };

  if (loading) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <RefreshCw className="mx-auto mb-3 h-8 w-8 animate-spin text-emerald-600" />
        <p className="text-slate-600">Loading products...</p>
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 mb-1">Products</h1>
            <p className="text-sm text-slate-500">Manage your product catalog ({total.toLocaleString()} products).</p>
          </div>
          <button onClick={openAdd} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition flex items-center gap-2">
            <Plus className="w-4 h-4" /> Add Product
          </button>
        </div>
        {error && <div role="alert" className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700"><AlertTriangle className="mr-1 inline h-4 w-4" />{error}</div>}

        <div className="mb-4 flex justify-end">
          <label className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <span>Cost filter</span>
            <select
              aria-label="Filter products by cost"
              value={missingCostOnly ? "missing" : "all"}
              onChange={(event) => {
                setPage(1);
                setMissingCostOnly(event.target.value === "missing");
              }}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2"
            >
              <option value="all">All products</option>
              <option value="missing">Missing cost only</option>
            </select>
          </label>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">#</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Product</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Cost status</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Price</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.length === 0 ? (
                <tr><td colSpan={4} className="px-5 py-10 text-center text-slate-500">No products found.</td></tr>
              ) : (
                products.map((p, i) => (
                  <tr key={p._id || i} className="group hover:bg-slate-50">
                    <td className="px-5 py-3 text-slate-600">{(page - 1) * PAGE_SIZE + i + 1}</td>
                    <td className="px-5 py-3 font-medium text-slate-900">{p.name || p.title || "Unnamed"}</td>
                    <td className="px-5 py-3">
                      {Number(p.purchaseCost) > 0
                        ? <span className="text-sm text-emerald-700">Recorded</span>
                        : <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-800"><AlertTriangle className="h-3 w-3" /> Missing cost</span>}
                    </td>
                    <td className="px-5 py-3 text-right text-slate-600">{p.price != null ? `৳ ${Number(p.price).toLocaleString("en-BD")}` : "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
          {pages > 1 && (
            <div className="flex items-center justify-between border-t border-slate-200 px-5 py-3">
              <p className="text-sm text-slate-500">
                Showing {(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total.toLocaleString()}
              </p>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                  disabled={page === 1}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Previous
                </button>
                <span className="text-sm text-slate-600">Page {page} of {pages}</span>
                <button
                  type="button"
                  onClick={() => setPage((current) => Math.min(pages, current + 1))}
                  disabled={page >= pages}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Add Product Modal */}
        {modalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            <div className="fixed inset-0 bg-black/40 backdrop-blur-sm" onClick={closeModal} />
            <div className="relative w-full max-w-lg mx-auto p-4 sm:p-6 max-h-[90vh] overflow-y-auto">
              <div className="bg-white rounded-2xl shadow-xl border border-slate-200 p-6 sm:p-8">
                <div className="flex items-center justify-between mb-6">
                  <h2 className="text-lg font-bold text-slate-900">Add Product</h2>
                  <button onClick={closeModal} className="p-2 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100">
                    <X className="w-5 h-5" />
                  </button>
                </div>
                <form onSubmit={createProduct} className="space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Product Name <span className="text-rose-500">*</span></label>
                    <input type="text" value={form.name} onChange={handleChange("name")} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" placeholder="e.g. ECOM Electric Kettle" required />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Barcode (optional)</label>
                    <input type="text" value={form.barcode} onChange={handleChange("barcode")} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" placeholder="Scan or enter barcode" />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Description</label>
                    <textarea value={form.description} onChange={handleChange("description")} rows={3} className="w-full h-32 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" placeholder="Product description..." />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Price (৳)</label>
                      <input type="number" value={form.price} onChange={handleChange("price")} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" placeholder="0" required />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-slate-600 mb-1">Stock</label>
                      <input type="number" value={form.stock} onChange={handleChange("stock")} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" placeholder="0" required />
                    </div>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Image URL (optional)</label>
                    <input type="url" value={form.image} onChange={handleChange("image")} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" placeholder="https://example.com/image.jpg" />
                    <label className="mt-3 block text-xs font-semibold text-slate-600 mb-1">Upload images to Cloudinary (up to 8, 5 MB each)</label>
                    <input type="file" accept="image/jpeg,image/png,image/webp,image/gif" multiple onChange={(event) => setForm((current) => ({ ...current, imageFiles: Array.from(event.target.files || []).slice(0, 8) }))} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" />
                    {form.imageFiles.length > 0 && <p className="mt-1 text-xs text-slate-500">{form.imageFiles.length} file(s) selected</p>}
                  </div>
                  <details className="rounded-xl border border-slate-200 px-4 py-3">
                    <summary className="cursor-pointer text-sm font-semibold text-slate-800">Builder assignment (optional)</summary>
                    <div className="mt-4 space-y-4">
                      <div className="grid gap-3 sm:grid-cols-2">
                        <label className="text-xs font-semibold text-slate-600">
                          PC Builder slot
                          <select value={form.componentType} onChange={handleChange("componentType")} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal">
                            <option value="">Not a PC component</option>
                            <option value="cpu">CPU / Processor</option>
                            <option value="motherboard">Motherboard</option>
                            <option value="ram">RAM</option>
                            <option value="ssd">SSD</option>
                            <option value="hdd">HDD</option>
                            <option value="case">Casing</option>
                            <option value="keyboard">Keyboard</option>
                            <option value="mouse">Mouse</option>
                            <option value="monitor">Monitor</option>
                            <option value="cooler">CPU Cooler</option>
                            <option value="gpu">Graphics Card</option>
                            <option value="psu">Power Supply</option>
                            <option value="case-fan">Casing Fan</option>
                            <option value="ups">UPS</option>
                            <option value="optical-drive">Optical Device</option>
                            <option value="other">Other Component</option>
                          </select>
                        </label>
                        <label className="text-xs font-semibold text-slate-600">
                          CC Camera Builder slot
                          <select value={form.ccSlot} onChange={handleChange("ccSlot")} className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-normal">
                            <option value="">Not a CC component</option>
                            <option value="camera">Camera</option>
                            <option value="recorder">Video Recorder</option>
                            <option value="storage">Storage</option>
                            <option value="power">Power Source</option>
                            <option value="connector">Connector</option>
                            <option value="cable">Cable</option>
                            <option value="display">Display</option>
                            <option value="keyboard">Keyboard</option>
                            <option value="router">Router</option>
                            <option value="other">Other Component</option>
                          </select>
                        </label>
                      </div>
                      <label className="block text-xs font-semibold text-slate-600">
                        CC component type (optional)
                        <input value={form.ccType} onChange={handleChange("ccType")} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal" placeholder="e.g. rj45, bnc, combo" />
                      </label>
                      <p className="text-xs font-semibold text-slate-600">PC compatibility details (optional)</p>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {[
                          ["socket", "CPU socket", "e.g. AM5, LGA1700"],
                          ["ramType", "RAM type", "e.g. DDR4, DDR5"],
                          ["formFactor", "Motherboard form factor", "e.g. ATX, mATX"],
                          ["supportedSockets", "Cooler supported sockets", "Comma-separated"],
                          ["supportedFormFactors", "Case supported form factors", "Comma-separated"],
                          ["wattage", "PSU wattage (W)", "e.g. 750"],
                          ["tdp", "CPU/GPU TDP (W)", "e.g. 125"],
                          ["lengthMm", "GPU length (mm)", "e.g. 300"],
                          ["maxGpuLengthMm", "Case max GPU length (mm)", "e.g. 340"],
                        ].map(([key, label, placeholder]) => (
                          <label key={key} className="text-xs font-semibold text-slate-600">
                            {label}
                            <input
                              type={["wattage", "tdp", "lengthMm", "maxGpuLengthMm"].includes(key) ? "number" : "text"}
                              min={["wattage", "tdp", "lengthMm", "maxGpuLengthMm"].includes(key) ? "0" : undefined}
                              value={form[key]}
                              onChange={handleChange(key)}
                              placeholder={placeholder}
                              className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal"
                            />
                          </label>
                        ))}
                      </div>
                    </div>
                  </details>
                  <div className="flex justify-end gap-2 pt-4">
                    <button type="button" onClick={closeModal} className="px-4 py-2.5 rounded-lg text-sm text-slate-600 hover:bg-slate-100">Cancel</button>
                    <button type="submit" disabled={creating} className="px-4 py-2.5 rounded-lg text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60">
                      {creating ? "Creating…" : <><Save className="w-4 h-4 mr-2" /> Create Product</>}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
