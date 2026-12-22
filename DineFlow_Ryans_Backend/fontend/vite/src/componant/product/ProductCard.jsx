import { Link } from "react-router-dom";
import ProductActions from "./ProductActions";
import ProductImage from "./ProductImage";

export default function ProductCard({ p }) {
  const img = p.images && p.images.length ? p.images[0] : "/no-image.svg";
  const categorySlug = p.category?.slug || p.categorySlug || "";
  const categoryName = p.category?.name || p.categoryName || "";
  return (
    <Link to={`/product/${p.slug}`} className="relative group block overflow-hidden">
      <div className="border border-slate-200 rounded-xl p-3 bg-white hover:shadow-md transition-all duration-200 flex flex-col h-full">
        <div className="relative aspect-[4/5] bg-slate-100 rounded-lg overflow-hidden mb-2 flex items-center justify-center">
          <ProductImage
            src={img}
            alt={p.name}
            categorySlug={categorySlug}
            categoryName={categoryName}
            width="100%"
            height="100%"
          />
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
