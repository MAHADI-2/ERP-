import { useEffect, useState } from "react";
import { ArrowDown, ArrowUpRight, LoaderCircle, RefreshCw } from "lucide-react";
import { Link } from "react-router-dom";
import API from "../../services/api";

const DEFAULT_PAGE_SIZE = 10;
const MONTH_AND_YEAR = new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
}).format(new Date());

const formatPrice = (price) => `৳${Number(price || 0).toLocaleString("en-BD")}`;

const DynamicPriceTable = ({ categoryName, categorySlug, limit = DEFAULT_PAGE_SIZE }) => {
    const [resolvedCategoryName, setResolvedCategoryName] = useState(categoryName || categorySlug);
    const [products, setProducts] = useState([]);
    const [page, setPage] = useState(1);
    const [pages, setPages] = useState(0);
    const [total, setTotal] = useState(0);
    const [loading, setLoading] = useState(true);
    const [loadingMore, setLoadingMore] = useState(false);
    const [error, setError] = useState("");
    const [moreError, setMoreError] = useState("");
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        let isCurrentRequest = true;

        API.get(`/category-prices/${encodeURIComponent(categorySlug)}`, {
            params: {
                page: 1,
                limit,
            },
        })
            .then((response) => {
                if (!isCurrentRequest) return;
                const data = response.data || {};
                setError("");
                setResolvedCategoryName(data.category?.name || categorySlug);
                setProducts(Array.isArray(data.products) ? data.products : []);
                setPage(Number(data.page) || 1);
                setPages(Number(data.pages) || 0);
                setTotal(Number(data.total) || 0);
            })
            .catch((requestError) => {
                if (!isCurrentRequest) return;
                console.error("Error fetching category price table:", requestError);
                setError("We couldn't load prices right now. Please try again.");
            })
            .finally(() => {
                if (isCurrentRequest) setLoading(false);
            });

        return () => {
            isCurrentRequest = false;
        };
    }, [categorySlug, limit, reloadKey]);

    const loadMore = async () => {
        if (loadingMore || page >= pages) return;

        const nextPage = page + 1;
        setLoadingMore(true);
        setMoreError("");
        try {
            const response = await API.get(`/category-prices/${encodeURIComponent(categorySlug)}`, {
                params: {
                    page: nextPage,
                    limit,
                },
            });
            const data = response.data || {};
            const nextProducts = Array.isArray(data.products) ? data.products : [];
            setProducts((currentProducts) => {
                const existingIds = new Set(currentProducts.map((product) => product._id));
                return [
                    ...currentProducts,
                    ...nextProducts.filter((product) => !existingIds.has(product._id)),
                ];
            });
            setPage(Number(data.page) || nextPage);
            setPages(Number(data.pages) || pages);
            setTotal(Number(data.total) || total);
        } catch (requestError) {
            console.error("Error loading more category prices:", requestError);
            setMoreError("More prices couldn't be loaded. Please try again.");
        } finally {
            setLoadingMore(false);
        }
    };

    return (
        <section className="mt-8 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-col gap-4 border-b border-slate-100 bg-gradient-to-br from-slate-50 via-white to-emerald-50/60 px-5 py-6 sm:flex-row sm:items-end sm:justify-between sm:px-7">
                <div>
                    <p className="mb-2 inline-flex items-center gap-1.5 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold uppercase tracking-wide text-emerald-800">
                        <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
                        Popular picks
                    </p>
                    <h2 className="text-xl font-extrabold tracking-tight text-slate-950 sm:text-2xl">
                        {resolvedCategoryName} Price in BD - {MONTH_AND_YEAR}
                    </h2>
                    <p className="mt-1.5 text-sm text-slate-600">
                        Compare popular products and current listed prices from our catalog.
                    </p>
                </div>
                {!loading && !error && (
                    <span className="text-sm font-medium text-slate-500">
                        {total.toLocaleString("en-BD")} {total === 1 ? "product" : "products"}
                    </span>
                )}
            </div>

            <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-left">
                    <thead className="bg-slate-50 text-xs font-bold uppercase tracking-wider text-slate-500">
                        <tr>
                            <th scope="col" className="px-5 py-3.5 sm:px-7">Product Name</th>
                            <th scope="col" className="px-5 py-3.5 text-right sm:px-7">Taka / BDT</th>
                        </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-sm">
                        {loading ? (
                            <tr>
                                <td colSpan="2" className="px-5 py-10 text-center text-slate-500">
                                    <span className="inline-flex items-center gap-2">
                                        <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                                        Loading current prices…
                                    </span>
                                </td>
                            </tr>
                        ) : error ? (
                            <tr>
                                <td colSpan="2" className="px-5 py-10 text-center text-sm text-rose-700">
                                    <span>{error}</span>
                                    <button
                                        type="button"
                                        onClick={() => setReloadKey((current) => current + 1)}
                                        className="ml-2 inline-flex items-center gap-1 font-bold underline underline-offset-2"
                                    >
                                        <RefreshCw className="h-3 w-3" aria-hidden="true" />
                                        Retry
                                    </button>
                                </td>
                            </tr>
                        ) : products.length === 0 ? (
                            <tr>
                                <td colSpan="2" className="px-5 py-10 text-center text-slate-500">
                                    No products are currently listed in this category.
                                </td>
                            </tr>
                        ) : (
                            products.map((product) => (
                                <tr key={product._id} className="transition-colors hover:bg-emerald-50/50">
                                    <td className="px-5 py-3.5 sm:px-7">
                                        <Link
                                            to={`/product/${product.slug}`}
                                            className="group inline-flex items-center gap-1.5 font-semibold text-slate-800 transition-colors hover:text-emerald-700"
                                        >
                                            {product.name}
                                            <ArrowUpRight
                                                className="h-3.5 w-3.5 shrink-0 text-slate-400 transition group-hover:text-emerald-600"
                                                aria-hidden="true"
                                            />
                                        </Link>
                                    </td>
                                    <td className="px-5 py-3.5 text-right font-bold tabular-nums text-slate-950 sm:px-7">
                                        {formatPrice(product.finalPrice ?? product.price)}
                                    </td>
                                </tr>
                            ))
                        )}
                    </tbody>
                </table>
            </div>

            {!loading && !error && products.length > 0 && (
                <div className="flex flex-col items-center gap-2 border-t border-slate-100 px-5 py-5">
                    {page < pages ? (
                        <button
                            type="button"
                            onClick={loadMore}
                            disabled={loadingMore}
                            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-slate-950 px-5 py-2.5 text-sm font-bold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-60"
                        >
                            {loadingMore ? (
                                <LoaderCircle className="h-4 w-4 animate-spin" aria-hidden="true" />
                            ) : (
                                <ArrowDown className="h-4 w-4" aria-hidden="true" />
                            )}
                            {loadingMore ? "Loading…" : "See more prices"}
                        </button>
                    ) : (
                        <p className="text-xs font-medium text-slate-500">
                            Showing all {products.length} available products.
                        </p>
                    )}
                    {moreError && (
                        <p role="status" className="flex flex-wrap items-center justify-center gap-2 text-sm text-rose-700">
                            {moreError}
                            <button
                                type="button"
                                onClick={loadMore}
                                className="inline-flex items-center gap-1 font-bold underline underline-offset-2"
                            >
                                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                                Retry
                            </button>
                        </p>
                    )}
                </div>
            )}
        </section>
    );
};

export default DynamicPriceTable;
