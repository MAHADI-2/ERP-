import { Link } from "react-router-dom";

export default function MegaMenuFlyout({ grandchild, topSlug, onClose, left, top }) {
  const brands = grandchild.brands || [];

  return (
    <div
      className="absolute z-50 max-h-[50dvh] w-52 max-w-[calc(100vw-2rem)] overflow-y-auto rounded-lg border border-slate-300 bg-white p-2 text-xs shadow-xl"
      style={{ left, top }}
    >
      <Link
        to={`/category/${grandchild.slug}`}
        onClick={onClose}
        className="block px-3 py-2 text-slate-700 hover:bg-emerald-50 hover:text-emerald-600 rounded text-sm"
      >
        All Brands
      </Link>
      {brands.map((b) => (
        <Link
          key={b._id || b.slug}
          to={`/category/${topSlug}?brand=${b.slug}`}
          onClick={onClose}
          className="block px-3 py-2 text-slate-700 hover:bg-emerald-50 hover:text-emerald-600 rounded text-sm"
        >
          {b.name}
        </Link>
      ))}
    </div>
  );
}
