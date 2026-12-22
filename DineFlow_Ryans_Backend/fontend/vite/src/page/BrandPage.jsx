import { useState, useEffect } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import API from "../services/api";
import ProductActions from "../componant/product/ProductActions";
import ProductImage from "../componant/product/ProductImage";

const BrandPage = () => {
  const { slug } = useParams();
  const navigate = useNavigate();

  const [brand, setBrand] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);

  useEffect(() => {
    const loadBrand = async () => {
      setLoading(true);
      try {
        const bRes = await API.get(`/brands/${slug}`);
        setBrand(bRes.data.data);
      } catch (err) {
        setNotFound(true);
      }

      try {
        const pRes = await API.get(`/brands/${slug}/products`, { params: { page, limit: 12 } });
        setProducts(pRes.data.products || []);
        setPages(pRes.data.pages || 1);
      } catch (err) {
        setProducts([]);
      }
      setLoading(false);
    };
    loadBrand();
  }, [slug, page]);

  if (notFound) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <h1 className="text-2xl font-bold text-slate-900 mb-2">Brand not found</h1>
        <p className="text-slate-600 mb-6">The brand you are looking for does not exist.</p>
        <Link to="/" className="bg-emerald-500 text-white px-5 py-2 rounded hover:bg-emerald-600">
          Back to Home
        </Link>
      </div>
    );
  }

  if (loading || !brand) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <p className="text-slate-600">Loading brand...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen py-6">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {/* Breadcrumb */}
        <nav className="flex flex-wrap gap-1 text-xs text-slate-500 mb-6">
          <Link to="/" className="hover:text-emerald-600">Home</Link>
          <span className="text-slate-400">&gt;</span>
          <span className="font-medium text-slate-900">{brand.name}</span>
        </nav>

        {/* Brand header */}
        <div className="flex flex-col lg:flex-row lg:items-start gap-6 mb-10 border-b border-slate-100 pb-6">
          <div className="w-24 h-24 rounded-full bg-emerald-50 flex items-center justify-center overflow-hidden flex-shrink-0">
            {brand.logo ? (
              <img src={brand.logo} alt={brand.name} className="w-full h-full object-contain" onError={(e) => { e.target.src = ""; }} />
            ) : null}
          </div>
          <div className="flex-1">
            <h1 className="text-2xl lg:text-3xl font-bold text-slate-900 mb-1">{brand.name}</h1>
            {brand.description && (
              <p className="text-slate-600 text-sm leading-relaxed">{brand.description}</p>
            )}
            <div className="mt-4 flex items-center gap-3 text-sm text-slate-500">
              <span>{brand.isFeatured ? "Featured" : "Active"} Brand</span>
              {brand.country && (
                <>
                  <span className="text-slate-400">•</span>
                  <span>{brand.country}</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Products */}
        <div className="flex justify-between items-start mb-4">
          <h2 className="text-lg font-bold text-slate-900">Products from {brand.name}</h2>
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <span>Page {page} of {pages}</span>
          </div>
        </div>

        {products.length === 0 ? (
          <p className="text-center py-16 text-slate-500 text-sm">No products available for this brand.</p>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
            {products.map((p) => (
              <Link
                key={p._id}
                to={`/product/${p.slug}`}
                className="relative group overflow-hidden border rounded-md p-3 hover:shadow bg-white flex flex-col justify-between"
              >
                <div className="relative aspect-[4/5] bg-slate-100 rounded-lg overflow-hidden mb-2 flex items-center justify-center">
                  <ProductImage
                    src={p.images && p.images.length ? p.images[0] : "/no-image.svg"}
                    alt={p.name}
                    width="100%"
                    height="100%"
                  />
                  <ProductActions productId={p._id} />
                </div>
                <p className="text-sm font-semibold text-slate-800 line-clamp-2 leading-snug">{p.name}</p>
                <p className="font-bold text-slate-900 mt-auto">Tk {p.finalPrice?.toLocaleString("en-US")}</p>
                {p.discountPercent > 0 && (
                  <p className="text-xs text-purple-600 font-semibold">Save {p.discountPercent}%</p>
                )}
              </Link>
            ))}
          </div>
        )}

        {/* Pagination */}
        {pages > 1 && (
          <div className="mt-8 flex items-center justify-center gap-2">
            <button
              onClick={() => setPage((p) => Math.max(p - 1, 1))}
              disabled={page === 1}
              className="px-3 py-1.5 border rounded text-sm hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Prev
            </button>
            <button
              onClick={() => setPage((p) => Math.min(p + 1, pages))}
              disabled={page === pages}
              className="px-3 py-1.5 border rounded text-sm hover:bg-slate-50 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              Next
            </button>
          </div>
        )}
      </div>
    </div>
  );
};

export default BrandPage;
