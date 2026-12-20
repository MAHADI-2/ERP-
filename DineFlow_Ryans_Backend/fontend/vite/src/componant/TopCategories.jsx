import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { RefreshCw } from "lucide-react";
import API from "../services/api";
import CategoryIcon from "./CategoryIcon";

const TopCategories = () => {
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [retryKey, setRetryKey] = useState(0);

    useEffect(() => {
        const fetchTopCategories = async () => {
            setLoading(true);
            setError(null);
            try {
                const response = await API.get("/categories/top");
                const data = Array.isArray(response.data?.data) ? response.data.data : [];
                setCategories(data);
                setError(null);
            } catch (err) {
                console.error("Error fetching top categories:", err);
                setError(err.message || "Failed to load top categories");
            } finally {
                setLoading(false);
            }
        };
        fetchTopCategories();
    }, [retryKey]);

    const skeletonItems = [1, 2, 3, 4, 5, 6, 7, 8];

    return (
        <section className="mx-auto my-5 max-w-7xl px-4 sm:px-6 lg:px-8">
            <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">
            <div className="mb-4 flex items-end justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                    <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">Top Categories</h2>
                </div>
                <Link
                    to="/categories"
                    className="inline-flex min-h-9 shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700 transition-colors hover:text-emerald-800 sm:text-sm"
                >
                    All categories <span aria-hidden="true">→</span>
                </Link>
            </div>

            {/* Loading skeletons */}
            {loading && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10">
                    {skeletonItems.map((_, i) => (
                        <div key={i} className="flex min-h-24 flex-col items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-3 animate-pulse">
                            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-white sm:h-12 sm:w-12" />
                            <span className="mt-2 h-3 w-14 rounded bg-slate-200" />
                        </div>
                    ))}
                </div>
            )}

            {/* Empty state */}
            {!loading && !categories.length && !error && (
                <div className="flex flex-col items-center justify-center py-10 text-slate-500">
                    <p className="text-sm font-medium">No top categories available</p>
                </div>
            )}

            {/* Error state */}
            {!loading && !categories.length && error && (
                <div className="flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-300 bg-slate-50 px-4 py-8 text-center">
                    <p className="text-sm font-semibold text-slate-700">Categories couldn't load right now.</p>
                    <p className="mt-1 text-xs text-slate-500">Check your connection and try again.</p>
                    <button
                        type="button"
                        onClick={() => setRetryKey((current) => current + 1)}
                        className="mt-3 inline-flex min-h-9 items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:border-emerald-300 hover:text-emerald-700"
                    >
                        <RefreshCw className="h-3.5 w-3.5" /> Try again
                    </button>
                </div>
            )}

            {/* Category grid */}
            {!loading && categories.length > 0 && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 sm:gap-3 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10">
                    {categories.map((cat) => (
                        <Link
                            key={cat._id || cat.slug}
                            to={`/category/${cat.slug}`}
                            className="store-grid-card group flex min-h-24 flex-col items-center justify-center rounded-lg border border-slate-200 bg-white p-2.5 text-center hover:border-emerald-200 hover:shadow-sm sm:p-3"
                        >
                            {/* Category icon tile */}
                            <div className="mb-2 flex h-10 w-10 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700 transition-colors group-hover:bg-emerald-100 sm:h-12 sm:w-12">
                                <CategoryIcon category={cat} size={32} />
                            </div>

                            {/* Category name */}
                            <span className="line-clamp-2 text-xs font-semibold text-slate-700 group-hover:text-emerald-700 sm:text-sm">
                                {cat.name}
                            </span>
                        </Link>
                    ))}
                </div>
            )}
            </div>
        </section>
    );
};

export default TopCategories;
