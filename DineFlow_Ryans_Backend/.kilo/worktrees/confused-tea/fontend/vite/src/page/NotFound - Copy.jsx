import { Link, useLocation } from "react-router-dom";
import { Compass } from "lucide-react";

/**
 * 404 page. Makes an unresolved Link/navigate target visible instead of
 * rendering a blank screen.
 */
export default function NotFound() {
  const location = useLocation();
  return (
    <div className="mx-auto max-w-3xl px-4 py-20 text-center">
      <Compass className="mx-auto mb-4 h-12 w-12 text-slate-300" />
      <h1 className="text-2xl font-bold text-slate-900">Page not found</h1>
      <p className="mt-2 text-sm text-slate-500">
        No route matches <code className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">{location.pathname}</code>.
      </p>
      <div className="mt-6 flex justify-center gap-3">
        <Link to="/" className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700">
          Go to store
        </Link>
        <Link to="/admin/dashboard" className="rounded-xl border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50">
          Admin dashboard
        </Link>
      </div>
    </div>
  );
}
