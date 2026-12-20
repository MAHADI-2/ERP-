import { Link } from "react-router-dom";
import ProductCard from "./ProductCard";

export default function SimilarProducts({ products, categorySlug }) {
  const items = (products || []).slice(0, 3);
  if (!items.length) return null;
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between mb-2">
        <span className="inline-block bg-[#0b132b] text-white text-xs font-bold px-3 py-1 rounded-l-lg rounded-r-3xl uppercase tracking-tight">
          Similar Products
        </span>
        <Link to={categorySlug ? `/category/${categorySlug}` : "/"} className="text-xs font-semibold text-emerald-600 hover:text-emerald-700">
          View all &gt;
        </Link>
      </div>
      <div className="grid grid-cols-1 gap-3">
        {items.map((p) => (
          <ProductCard key={p._id} p={p} />
        ))}
      </div>
    </div>
  );
}
