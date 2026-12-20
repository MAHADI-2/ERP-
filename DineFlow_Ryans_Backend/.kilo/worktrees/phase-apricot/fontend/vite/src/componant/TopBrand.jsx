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
    <div className="max-w-7xl mx-auto px-4 sm:px-6 my-6">
      {/* Header: dark badge ribbon title + See all link */}
      <div className="flex justify-between items-center mb-4 border-b border-slate-200 pb-2">
        <h2 className="inline-block bg-[#0b132b] text-white text-xs sm:text-sm font-bold px-3 py-1.5 rounded-l-lg rounded-r-3xl uppercase tracking-tight">
          Top Brands
        </h2>
        <Link
          to="/brands"
          className="text-xs sm:text-sm font-semibold text-emerald-600 hover:text-emerald-700 transition-colors"
        >
          See all brands &gt;
        </Link>
      </div>

      {/* Loading skeletons */}
      {loading && (
        <div className="grid grid-cols-2 sm:grid-cols-4 md:grid-cols-6 gap-4">
          {skeletonItems.map((_, i) => (
            <div key={i} className="h-8 rounded-full bg-slate-200 animate-pulse" />
          ))}
        </div>
      )}

      {/* Empty state */}
      {!loading && brands.length === 0 && (
        <p className="text-center py-12 text-slate-500 text-sm">No top brands available</p>
      )}

      {/* Brand text grid */}
      {!loading && brands.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6 gap-x-6 gap-y-3">
          {brands.map((b) => (
            <Link
              key={b._id}
              to={`/brand/${b.slug}`}
              className="border border-gray-200 rounded-lg p-4 flex items-center justify-center bg-sky-300 hover:border-gray-400 hover:bg-sky-400 hover:shadow-sm transition-all"
            >
              {b.name}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
};

export default TopBrand;
