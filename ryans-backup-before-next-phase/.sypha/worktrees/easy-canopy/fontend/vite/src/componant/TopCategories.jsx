import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import API from "../services/api";
import CategoryIcon from "./CategoryIcon";

const TopCategories = () => {
    const [categories, setCategories] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);

    useEffect(() => {
        const fetchTopCategories = async () => {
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
    }, []);

    const skeletonItems = [1, 2, 3, 4, 5, 6, 7, 8];

    return (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 my-6 bg-white py-4 rounded-lg shadow-sm border border-slate-100">
            {/* Header: dark badge ribbon title + See all link */}
            <div className="flex justify-between items-center mb-4 border-b border-slate-200 pb-2">
                <h2 className="inline-block bg-[#0b132b] text-white text-xs sm:text-sm font-bold px-3 py-1.5 rounded-l-lg rounded-r-3xl uppercase tracking-tight">
                    Top Categories
                </h2>
                <Link
                    to="/categories"
                    className="text-xs sm:text-sm font-semibold text-emerald-600 hover:text-emerald-700 transition-colors"
                >
                    See all categories &gt;
                </Link>
            </div>

            {/* Loading skeletons */}
            {loading && (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 gap-3 sm:gap-4">
                    {skeletonItems.map((_, i) => (
                        <div key={i} className="flex flex-col items-center justify-center p-3 bg-slate-100 border border-slate-200 rounded-lg animate-pulse">
                            <div className="w-12 h-12 sm:w-14 sm:h-14 rounded-full bg-white flex items-center justify-center" />
                            <span className="text-xs font-medium text-slate-400 line-clamp-2 w-full" />
                        </div>
                    ))}
                </div>
            )}

            {/* Empty state */}
            {!loading && !categories.length && !error && (
                <div className="flex flex-col items-center justify-center py-12 text-slate-500">
                    <p className="text-sm font-medium">No top categories available</p>
                </div>
            )}

            {/* Error state */}
            {!loading && !categories.length && error && (
                <div className="flex flex-col items-center justify-center py-12 text-red-600">
                    <p className="text-sm font-medium">{error}</p>
                </div>
            )}

            {/* Category grid */}
            {!loading && categories.length > 0 && (
                <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 lg:grid-cols-8 xl:grid-cols-10 gap-3 sm:gap-4">
                    {categories.map((cat) => (
                        <Link
                            key={cat._id || cat.slug}
                            to={`/category/${cat.slug}`}
                            className="group flex flex-col items-center justify-center p-3 bg-white border border-slate-200 rounded-lg hover:-translate-y-0.5 transition duration-200 text-center"
                        >
                            {/* Category icon tile */}
                            <div className="flex items-center justify-center mb-2 w-full h-10 sm:h-12 rounded-lg bg-emerald-50 group-hover:bg-emerald-100 transition-colors">
                                <CategoryIcon category={cat} size={44} />
                            </div>

                            {/* Category name */}
                            <span className="text-sm font-semibold text-center text-slate-700 group-hover:text-emerald-600 line-clamp-2">
                                {cat.name}
                            </span>
                        </Link>
                    ))}
                </div>
            )}
        </section>
    );
};

export default TopCategories;
