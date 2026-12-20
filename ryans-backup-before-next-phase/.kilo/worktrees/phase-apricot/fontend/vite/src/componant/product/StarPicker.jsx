import { Star } from "lucide-react";

export default function StarPicker({ value, onChange, className = "" }) {
  const stars = [1, 2, 3, 4, 5];
  return (
    <div className={`flex items-center gap-1 ${className}`} role="radiogroup" aria-label="Rating">
      {stars.map((n) => (
        <button
          key={n}
          type="button"
          onClick={() => onChange(n)}
          aria-checked={value === n}
          className="w-6 h-6 rounded text-slate-300 hover:text-yellow-400 transition-colors focus:outline-none flex items-center justify-center"
        >
          {value >= n ? (
            <Star size={16} fill="currentColor" className="text-yellow-500" />
          ) : (
            <Star size={16} className="text-slate-300" />
          )}
        </button>
      ))}
    </div>
  );
}

export function StarRating({ rating, className = "" }) {
  const stars = [1, 2, 3, 4, 5];
  return (
    <div className={`flex items-center gap-0.5 ${className}`}>
      {stars.map((n) => (
        <Star key={n} size={14} className={n <= Math.round(rating) ? "text-yellow-400" : "text-slate-300"} />
      ))}
    </div>
  );
}
