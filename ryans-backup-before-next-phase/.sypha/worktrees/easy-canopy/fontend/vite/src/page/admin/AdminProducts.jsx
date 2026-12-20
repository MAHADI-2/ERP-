import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertTriangle, RefreshCw, Plus, X, Save, Upload, Image } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";

export default function AdminProducts() {
  const { userInfo } = useAuth();
  const navigate = useNavigate();
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [modalOpen, setModalOpen] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({
    name: "", description: "", price: "", stock: "", image: ""
  });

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
    API.get("/products")
      .then((res) => {
        const data = res.data?.data ?? res.data ?? [];
        const products = Array.isArray(data) ? data : (data && data.products ? data.products : []);
        setProducts(products);
      })
      .catch((err) => {
        setError(err.response?.data?.message || err.message || "Unable to load products.");
      })
      .finally(() => setLoading(false));
  }, [userInfo, navigate]);

  const openAdd = () => setModalOpen(true);
  const closeModal = () => { setModalOpen(false); setForm({ name: "", description: "", price: "", stock: "", image: "" }); };

  const handleChange = (k) => (e) => setForm((p) => ({ ...p, [k]: e.target.value }));

  const createProduct = async (e) => {
    e.preventDefault();
    setCreating(true);
    try {
      const payload = {
        name: form.name,
        description: form.description,
        shortDescription: form.description,
        price: Number(form.price) || 0,
        stock: Number(form.stock) || 0,
        images: form.image ? [form.image] : [],
        status: "published",
        isActive: true,
      };
      const res = await API.post("/products", payload);
      closeModal();
      const created = res.data?.data || res.data;
      if (created) setProducts((prev) => [created, ...prev]);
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
  if (error) {
    return (
      <div className="mx-auto max-w-7xl px-4 py-20 text-center">
        <AlertTriangle className="mx-auto mb-3 h-8 w-8 text-rose-400" />
        <p className="text-sm text-slate-500">{error}</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 px-4 py-6 sm:px-6 lg:px-8">
      <div className="mx-auto max-w-7xl">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold text-slate-900 mb-1">Products</h1>
            <p className="text-sm text-slate-500">Manage your product catalog ({products.length} products).</p>
          </div>
          <button onClick={openAdd} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-emerald-700 transition flex items-center gap-2">
            <Plus className="w-4 h-4" /> Add Product
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm overflow-hidden">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50">
                <th className="px-5 py-3 text-slate-500 font-semibold">#</th>
                <th className="px-5 py-3 text-slate-500 font-semibold">Product</th>
                <th className="px-5 py-3 text-slate-500 font-semibold text-right">Price</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {products.length === 0 ? (
                <tr><td colSpan={3} className="px-5 py-10 text-center text-slate-500">No products found.</td></tr>
              ) : (
                products.slice(0, 20).map((p, i) => (
                  <tr key={p._id || i} className="group hover:bg-slate-50">
                    <td className="px-5 py-3 text-slate-600">{i + 1}</td>
                    <td className="px-5 py-3 font-medium text-slate-900">{p.name || p.title || "Unnamed"}</td>
                    <td className="px-5 py-3 text-right text-slate-600">{p.price != null ? `৳ ${Number(p.price).toLocaleString("en-BD")}` : "—"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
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
                    <input type="text" value={form.name} onChange={handleChange("name")} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" placeholder="e.g. Esy Electric Kettle" required />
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
                    <label className="block text-xs font-semibold text-slate-600 mb-1">Image URL</label>
                    <input type="text" value={form.image} onChange={handleChange("image")} className="w-full h-10 rounded-lg border border-slate-300 bg-white px-3 text-sm focus:border-emerald-500 focus:ring-1 focus:ring-emerald-500" placeholder="https://example.com/image.jpg" />
                  </div>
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
