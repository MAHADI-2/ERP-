import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import API from "../services/api";

const TopBrand = () => {
  const [brands, setBrands] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchBrands = async () => {
      try {
        const response = await API.get("/brands/top");
        const data = Array.isArray(response.data?.data) ? response.data.data : [];
        setBrands(data);
        setLoading(false);
      } catch {
        setLoading(false);
      }
    };
    fetchBrands();
  }, []);

  const skeletonItems = [1, 2, 3, 4, 5, 6, 7, 8];

  return (
    <section className="mx-auto my-5 max-w-7xl px-4 sm:px-6 lg:px-8">
      <div className="mb-4 flex items-end justify-between gap-3 border-b border-slate-200 pb-3">
        <div>
          <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">Top Brands</h2>
        </div>
        <Link
          to="/brands"
          className="inline-flex min-h-9 shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700 transition-colors hover:text-emerald-800 sm:text-sm"
        >
          All brands <span aria-hidden="true">→</span>
        </Link>
      </div>

      {/* Loading skeletons */}
      {loading && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {skeletonItems.map((_, i) => (
            <div key={i} className="h-16 rounded-lg border border-slate-200 bg-white animate-pulse" />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && brands.length === 0 && (
        <p className="rounded-xl border border-dashed border-slate-300 bg-white py-10 text-center text-sm text-slate-500">No top brands available</p>
      )}

      {!loading && brands.length > 0 && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {brands.map((b) => (
            <Link
              key={b._id}
              to={`/brand/${b.slug}`}
              className="store-grid-card store-brand-card flex min-h-[72px] items-center justify-center rounded-lg border border-slate-200 bg-white px-3 py-4 text-center text-sm font-semibold text-slate-700 shadow-sm hover:border-emerald-300 hover:text-emerald-800 hover:shadow-md"
            >
              {b.name}
            </Link>
          ))}
        </div>
      )}
    </section>
  );
};

export default TopBrand;
