import { Link } from "react-router-dom";
import ProductActions from "./ProductActions";

export default function ProductCard({ p }) {
  const img = p.images && p.images.length ? p.images[0] : "https://via.placeholder.com/300x300?text=No+Image";
  return (
    <Link to={`/product/${p.slug}`} className="relative group block overflow-hidden">
      <div className="border border-slate-200 rounded-xl p-3 bg-white hover:shadow-md transition-all duration-200 flex flex-col h-full">
        <div className="relative aspect-[4/5] bg-slate-100 rounded-lg overflow-hidden mb-2 flex items-center justify-center">
          <img src={img} alt={p.name} className="w-full h-full object-contain" />
          <ProductActions productId={p._id} />
        </div>
        <p className="text-sm font-semibold text-slate-800 line-clamp-2 leading-snug">{p.name}</p>
        <div className="mt-auto pt-2">
          <p className="font-bold text-slate-900">Tk {p.finalPrice?.toLocaleString("en-US")}</p>
          {p.discountPercent > 0 && (
            <p className="text-xs text-purple-600 font-semibold">Save {p.discountPercent}%</p>
          )}
        </div>
      </div>
    </Link>
  );
}
