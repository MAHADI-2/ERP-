import { useState, useEffect } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { Grid2X2, List, SlidersHorizontal } from "lucide-react";
import API from "../services/api";
import CategoryIcon from "../componant/CategoryIcon";
import ProductActions from "../componant/product/ProductActions";
import ProductImage from "../componant/product/ProductImage";
import BuyingGuide from "../componant/category/BuyingGuide";
import DynamicPriceTable from "../componant/category/DynamicPriceTable";

const Category = () => {
    const { slug } = useParams();
    const [searchParams, setSearchParams] = useSearchParams();
    const searchQuery = searchParams.toString();
    const page = Math.max(Number.parseInt(searchParams.get("page"), 10) || 1, 1);
    const requestedLimit = Number.parseInt(searchParams.get("limit"), 10);
    const itemsPerPage = [20, 40, 60, 80, 100].includes(requestedLimit) ? requestedLimit : 20;
    const brand = searchParams.get("brand") || "";
    const activeTags = (searchParams.get("tag") || "").split(",").filter(Boolean);

    const [brands, setBrands] = useState([]);
    const [tags, setTags] = useState([]);
    const [filters, setFilters] = useState({ priceRange: { min: 0, max: 0 }, specs: {} });
    const [products, setProducts] = useState([]);
    const [totalProducts, setTotalProducts] = useState(0);
    const [totalPages, setTotalPages] = useState(1);
    const [categoryName, setCategoryName] = useState("");
    const [sort, setSort] = useState(searchParams.get("sort") || "");
    const [loading, setLoading] = useState(true);
    const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);
    const [viewMode, setViewMode] = useState("grid");
    const [openSections, setOpenSections] = useState(new Set(["price"]));
    const [minPrice, setMinPrice] = useState(searchParams.get("minPrice") || "");
    const [maxPrice, setMaxPrice] = useState(searchParams.get("maxPrice") || "");
    const [keyword, setKeyword] = useState(searchParams.get("keyword") || "");
    const [sliderMin, setSliderMin] = useState(Number(minPrice || filters.priceRange?.min || 0));
    const [sliderMax, setSliderMax] = useState(Number(maxPrice || filters.priceRange?.max || 0));
    const inStock = searchParams.get("inStock") === "true";
    const priceMin = filters.priceRange?.min || 0;
    const priceMax = filters.priceRange?.max || 0;

    useEffect(() => {
        const fetchBrands = async () => {
            try {
                const response = await API.get(`/brands/by-category/${slug}`);
                setBrands(response.data?.data?.brands || []);
                setCategoryName(response.data?.data?.category?.name || slug);
            } catch (error) {
                setBrands([]);
                console.error("Error fetching brands:", error);
            }
        };
        fetchBrands();
    }, [slug]);

    useEffect(() => {
        const fetchTags = async () => {
            try {
                const response = await API.get("/products/filters", { params: { category: slug } });
                setTags(response.data?.data?.tags || []);
                setFilters(response.data?.data || { priceRange: { min: 0, max: 0 }, specs: {} });
            } catch (error) {
                setTags([]);
                console.error("Error fetching tags:", error);
            }
        };
        fetchTags();
    }, [slug]);

    useEffect(() => {
        const fetchProducts = async () => {
            setLoading(true);
            try {
                const params = new URLSearchParams(searchQuery);
                const specs = Object.fromEntries(
                    [...params.entries()]
                        .filter(([key]) => key.startsWith("specs["))
                        .map(([key, value]) => [key.slice(6, -1), value])
                );
                const requestParams = {
                    category: slug,
                        brand: params.get("brand") || undefined,
                        tag: params.get("tag") || undefined,
                        sort: params.get("sort") || undefined,
                        minPrice: params.get("minPrice") || undefined,
                        maxPrice: params.get("maxPrice") || undefined,
                        search: params.get("keyword") || undefined,
                        inStock: params.get("inStock") || undefined,
                    page,
                    limit: itemsPerPage,
                };
                for (const [name, value] of Object.entries(specs)) {
                    requestParams[`specs[${name}]`] = value;
                }
                const response = await API.get("/products", {
                    params: requestParams,
                });
                setProducts(response.data?.products || []);
                setTotalProducts(response.data?.total || 0);
                setTotalPages(Math.max(response.data?.pages || 0, 1));
            } catch (error) {
                setProducts([]);
                setTotalProducts(0);
                setTotalPages(1);
                console.error("Error fetching products:", error);
            }
            setLoading(false);
        };
        fetchProducts();
    }, [slug, searchQuery, page, itemsPerPage]);

    useEffect(() => {
        const params = new URLSearchParams(searchQuery);
        setMinPrice(params.get("minPrice") || "");
        setMaxPrice(params.get("maxPrice") || "");
        setKeyword(params.get("keyword") || "");
    }, [searchQuery]);

    useEffect(() => {
        const timeoutId = setTimeout(() => {
            const params = new URLSearchParams(searchParams);
            const currentKeyword = params.get("keyword") || "";
            if (keyword !== currentKeyword) {
                if (keyword) params.set("keyword", keyword);
                else params.delete("keyword");
                params.delete("page");
                setSearchParams(params);
            }
        }, 300);

        return () => clearTimeout(timeoutId);
    }, [keyword, searchParams, setSearchParams]);

    useEffect(() => {
        setSliderMin(Number(minPrice || filters.priceRange?.min || 0));
        setSliderMax(Number(maxPrice || filters.priceRange?.max || 0));
    }, [minPrice, maxPrice, filters.priceRange]);

    const handleSortChange = (e) => {
        const newSort = e.target.value;
        setSort(newSort);
        const params = new URLSearchParams(searchParams);
        if (newSort) params.set("sort", newSort);
        else params.delete("sort");
        params.delete("page");
        setSearchParams(params);
    };

    const handleItemsPerPageChange = (event) => {
        const params = new URLSearchParams(searchParams);
        params.set("limit", event.target.value);
        params.delete("page");
        setSearchParams(params);
    };

    const goToPage = (nextPage) => {
        const params = new URLSearchParams(searchParams);
        params.set("page", String(nextPage));
        setSearchParams(params);
    };

    const toggleTag = (name) => {
        const next = activeTags.includes(name) ? activeTags.filter((t) => t !== name) : [...activeTags, name];
        const params = new URLSearchParams(searchParams);
        if (next.length) params.set("tag", next.join(","));
        else params.delete("tag");
        params.delete("page");
        setSearchParams(params);
    };

    const updateFilter = (key, value) => {
        const params = new URLSearchParams(searchParams);
        if (value) params.set(key, value);
        else params.delete(key);
        params.delete("page");
        setSearchParams(params);
        setMobileFiltersOpen(false);
    };

    const toggleSpec = (name, value) => {
        const params = new URLSearchParams(searchParams);
        const key = `specs[${name}]`;
        const selected = (params.get(key) || "").split(",").filter(Boolean);
        const next = selected.includes(value)
            ? selected.filter((item) => item !== value)
            : [...selected, value];
        if (next.length) params.set(key, next.join(","));
        else params.delete(key);
        params.delete("page");
        setSearchParams(params);
        setMobileFiltersOpen(false);
    };

    const applyPriceFilter = (event) => {
        event.preventDefault();
        const params = new URLSearchParams(searchParams);
        if (minPrice) params.set("minPrice", minPrice);
        else params.delete("minPrice");
        if (maxPrice) params.set("maxPrice", maxPrice);
        else params.delete("maxPrice");
        params.delete("page");
        setSearchParams(params);
        setMobileFiltersOpen(false);
    };

    const applyKeywordSearch = (event) => {
        event.preventDefault();
        const params = new URLSearchParams(searchParams);
        if (keyword) params.set("keyword", keyword);
        else params.delete("keyword");
        params.delete("page");
        setSearchParams(params);
        setMobileFiltersOpen(false);
    };

    const resetFilters = () => {
        setSearchParams(new URLSearchParams());
        setMinPrice("");
        setMaxPrice("");
        setSliderMin(priceMin);
        setSliderMax(priceMax);
        setMobileFiltersOpen(false);
    };

    const toggleSection = (name) => {
        const next = new Set(openSections);
        if (next.has(name)) next.delete(name);
        else next.add(name);
        setOpenSections(next);
    };

    const chipTags = tags.filter((t) => t.name !== slug && !brands.some((b) => b.slug === t.name));
    const specGroups = Object.entries(filters.specs || {})
        .filter(([, values]) => Object.keys(values || {}).length > 0)
        .sort(([a], [b]) => a.localeCompare(b));
    const hasActiveFilters = Boolean(
        brand || activeTags.length || inStock || searchParams.has("minPrice")
        || searchParams.has("maxPrice")
        || [...searchParams.keys()].some((key) => key.startsWith("specs[")),
    );
    const firstVisiblePage = Math.max(1, Math.min(page - 2, totalPages - 4));
    const visiblePages = Array.from(
        { length: Math.min(totalPages, 5) },
        (_, index) => firstVisiblePage + index,
    );

    const filterSidebar = (
        <aside className="h-full overflow-hidden border border-slate-200 bg-white shadow-sm">
            <div className="flex items-center justify-between bg-[#68bf44] px-3 py-2">
                <span className="flex items-center gap-2 text-sm font-bold text-white">
                    <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
                    Filter By
                </span>
                <button
                    type="button"
                    onClick={resetFilters}
                    className="text-xs font-semibold text-white underline underline-offset-2 hover:text-slate-100"
                >
                    Reset
                </button>
            </div>
            <div className="divide-y divide-slate-200 px-2.5">
                <div className="group py-3">
                    <div
                        onClick={() => toggleSection("price")}
                        className="flex cursor-pointer list-none items-center justify-between rounded-lg px-2.5 py-2 text-xs font-bold text-gray-900 transition-colors hover:bg-emerald-50 hover:text-emerald-800"
                        role="button"
                        aria-expanded={openSections.has("price")}
                    >
                        Price
                        <span className="text-emerald-600 font-bold text-[12px] transition-transform duration-200">
                            {openSections.has("price") ? "-" : "+"}
                        </span>
                    </div>
                    {openSections.has("price") && (
                        <form onSubmit={applyPriceFilter} className="space-y-3 py-2">
                            <p className="rounded-lg border border-emerald-100 bg-gradient-to-r from-emerald-50 to-emerald-100 px-2.5 py-2 text-[11px] font-semibold text-emerald-800">
                                ৳{Number(filters.priceRange?.min || 0).toLocaleString("en-US")} – ৳{Number(filters.priceRange?.max || 0).toLocaleString("en-US")}
                            </p>
                            <div className="grid grid-cols-2 gap-1.5">
                                <input
                                    aria-label="Minimum price"
                                    type="number"
                                    min="0"
                                    placeholder="Min"
                                    value={minPrice}
                                    onChange={(event) => setMinPrice(event.target.value)}
                                    className="min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20"
                                />
                                <input
                                    aria-label="Maximum price"
                                    type="number"
                                    min="0"
                                    placeholder="Max"
                                    value={maxPrice}
                                    onChange={(event) => setMaxPrice(event.target.value)}
                                    className="min-w-0 rounded-lg border border-slate-200 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none transition placeholder:text-slate-400 hover:border-slate-300 focus:border-emerald-500 focus:bg-white focus:ring-2 focus:ring-emerald-500/20"
                                />
                            </div>
                            <div className="relative pt-3 px-1 rounded-lg border border-slate-200 bg-white">
                                <div className="flex justify-between mb-1 text-[10px] font-bold text-slate-700 uppercase tracking-wider px-1">
                                    <span>Min</span>
                                    <span className="text-emerald-700">৳{sliderMin.toLocaleString("en-US")}</span>
                                </div>
                                <input
                                    type="range"
                                    min={priceMin}
                                    max={priceMax > priceMin ? priceMax : priceMin + 100000}
                                    step="100"
                                    value={sliderMin}
                                    onChange={(event) => {
                                        const value = Math.min(Number(event.target.value), sliderMax);
                                        setSliderMin(value);
                                        setMinPrice(String(value));
                                    }}
                                    className="w-full h-2 appearance-none cursor-pointer bg-slate-200 rounded-full accent-emerald-600 focus:outline-none z-10"
                                />
                                <div className="flex justify-between mb-1 text-[10px] font-bold text-slate-700 uppercase tracking-wider px-1 mt-3">
                                    <span>Max</span>
                                    <span className="text-emerald-700">৳{sliderMax.toLocaleString("en-US")}</span>
                                </div>
                                <input
                                    type="range"
                                    min={priceMin}
                                    max={priceMax > priceMin ? priceMax : priceMin + 100000}
                                    step="100"
                                    value={sliderMax}
                                    onChange={(event) => {
                                        const value = Math.max(Number(event.target.value), sliderMin);
                                        setSliderMax(value);
                                        setMaxPrice(String(value));
                                    }}
                                    className="w-full h-2 appearance-none cursor-pointer bg-slate-200 rounded-full accent-emerald-600 focus:outline-none z-10"
                                />
                            </div>
                            <button
                                type="submit"
                                className="w-full rounded-lg bg-gradient-to-r from-emerald-600 to-emerald-500 py-2.5 text-xs font-bold text-white shadow-sm shadow-emerald-600/25 transition hover:from-emerald-700 hover:to-emerald-600 active:scale-[0.99]"
                            >
                                Apply
                            </button>
                        </form>
                    )}
                </div>

                <div className="group py-3">
                    <div
                        onClick={() => toggleSection("availability")}
                        className="flex cursor-pointer list-none items-center justify-between rounded-lg px-2.5 py-2 text-xs font-bold text-gray-900 transition-colors hover:bg-emerald-50 hover:text-emerald-800"
                        role="button"
                        aria-expanded={openSections.has("availability")}
                    >
                        Availability
                        <span className="text-emerald-600 font-bold text-[12px] transition-transform duration-200">
                            {openSections.has("availability") ? "-" : "+"}
                        </span>
                    </div>
                    {openSections.has("availability") && (
                        <label className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-transparent px-2.5 py-2.5 text-xs leading-5 text-gray-800 transition-colors hover:border-emerald-100 hover:bg-emerald-50 hover:text-slate-900">
                            <input
                                type="checkbox"
                                checked={inStock}
                                onChange={() => updateFilter("inStock", inStock ? "" : "true")}
                                className="mt-0.5 h-3.5 w-3.5 shrink-0 accent-emerald-600"
                            />
                            Exclude Out of Stock Items
                        </label>
                    )}
                </div>

                <div className="group py-3">
                    <div
                        onClick={() => toggleSection("brand")}
                        className="flex cursor-pointer list-none items-center justify-between rounded-lg px-2.5 py-2 text-xs font-bold text-gray-900 transition-colors hover:bg-emerald-50 hover:text-emerald-800"
                        role="button"
                        aria-expanded={openSections.has("brand")}
                    >
                        Brand
                        <span className="text-emerald-600 font-bold text-[12px] transition-transform duration-200">
                            {openSections.has("brand") ? "-" : "+"}
                        </span>
                    </div>
                    {openSections.has("brand") && (
                        <div className="max-h-48 overflow-y-auto pt-1">
                            {brands.map((item) => (
                                <label key={item._id} className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-transparent px-2.5 py-2 text-xs text-gray-800 transition-colors hover:border-emerald-100 hover:bg-emerald-50 hover:text-slate-900">
                                    <input
                                        type="checkbox"
                                        checked={brand === item.slug}
                                        onChange={() => updateFilter("brand", brand === item.slug ? "" : item.slug)}
                                        className="h-3.5 w-3.5 shrink-0 accent-emerald-600"
                                    />
                                    <span className="flex-1">{item.name}</span>
                                    <span className="min-w-7 rounded-full bg-slate-100 px-1.5 py-0.5 text-center text-[10px] font-semibold tabular-nums text-gray-500">{item.productCount || 0}</span>
                                </label>
                            ))}
                        </div>
                    )}
                </div>

                {specGroups.map(([name, values]) => {
                    const selected = (searchParams.get(`specs[${name}]`) || "").split(",").filter(Boolean);
                    return (
                        <div key={name} className="group py-3">
                            <div
                                onClick={() => toggleSection(name)}
                                className="flex cursor-pointer list-none items-center justify-between rounded-lg px-2.5 py-2 text-xs font-bold text-gray-900 transition-colors hover:bg-emerald-50 hover:text-emerald-800"
                                role="button"
                                aria-expanded={openSections.has(name)}
                            >
                                {name}
                                <span className="text-emerald-600 font-bold text-[12px] transition-transform duration-200">
                                    {openSections.has(name) ? "-" : "+"}
                                </span>
                            </div>
                            {openSections.has(name) && (
                                <div className="max-h-48 overflow-y-auto pt-1">
                                    {Object.entries(values).map(([value, count]) => (
                                        <label key={value} className="flex cursor-pointer items-center gap-2.5 rounded-lg border border-transparent px-2.5 py-2 text-xs text-gray-800 transition-colors hover:border-emerald-100 hover:bg-emerald-50 hover:text-slate-900">
                                            <input
                                                type="checkbox"
                                                checked={selected.includes(value)}
                                                onChange={() => toggleSpec(name, value)}
                                                className="h-3.5 w-3.5 shrink-0 accent-emerald-600"
                                            />
                                            <span className="flex-1">{value}</span>
                                            <span className="min-w-7 rounded-full bg-slate-100 px-1.5 py-0.5 text-center text-[10px] font-semibold tabular-nums text-gray-500">{count}</span>
                                        </label>
                                    ))}
                                </div>
                            )}
                        </div>
                    );
                })}

                <div className="group py-3 border-t border-gray-200 pt-4">
                    <form onSubmit={applyKeywordSearch} className="space-y-2">
                        <input
                            aria-label="Keyword search"
                            type="text"
                            placeholder="Any Keyword"
                            value={keyword}
                            onChange={(event) => setKeyword(event.target.value)}
                            className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-emerald-500 focus:ring-2 focus:ring-emerald-500/20"
                        />
                        <button
                            type="submit"
                            className="w-full rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white shadow-sm shadow-emerald-600/20 transition hover:bg-emerald-700 active:scale-[0.99]"
                        >
                            Search
                        </button>
                    </form>
                </div>
            </div>
        </aside>
    );

    const imageOf = (p) => {
        const img = p.images?.[0];
        return typeof img === "string" ? img : img?.url;
    };

    const highlightsOf = (product) => {
        const details = [
            ...(Array.isArray(product.specifications)
                ? product.specifications
                    .filter((item) => item?.label && item?.value)
                    .map((item) => [item.label, item.value])
                : []),
            ...(product.specs && typeof product.specs === "object"
                ? Object.entries(product.specs)
                : []),
        ];
        const seen = new Set();
        return details
            .filter(([label, value]) => {
                const key = String(label).toLowerCase();
                if (!label || value == null || !String(value).trim() || seen.has(key)) return false;
                seen.add(key);
                return true;
            })
            .slice(0, 5);
    };

    return (
        <div className="w-full max-w-7xl mx-auto px-4 py-3">
            <nav aria-label="Breadcrumb" className="mb-2 flex items-center gap-2 border border-slate-200 bg-white px-3 py-1.5 text-xs text-slate-600">
                <Link to="/" className="font-semibold hover:text-emerald-700">Home</Link>
                <span aria-hidden="true">›</span>
                <span className="capitalize">{categoryName || slug}</span>
                <span aria-hidden="true">›</span>
                <span className="font-medium text-slate-800">All {categoryName || slug}</span>
            </nav>

            {/* Brand chips */}
            <div className="mb-1 flex min-h-8 flex-wrap items-center justify-center gap-1 border border-slate-200 bg-white px-2 py-1">
                {brands.map((b) => (
                    <Link
                        key={b._id}
                        to={brand === b.slug ? `/category/${slug}` : `/category/${slug}?brand=${b.slug}`}
                        className={`inline-flex items-center gap-1 border px-2 py-1 text-xs capitalize transition-colors ${
                            brand === b.slug
                                ? "border-emerald-600 bg-emerald-600 text-white"
                                : "border-slate-300 bg-white text-slate-700 hover:border-emerald-500 hover:text-emerald-700"
                        }`}
                    >
                        <span>{b.name}</span>
                        <span className={`text-[10px] ${brand === b.slug ? "text-white/80" : "text-slate-500"}`}>
                            {b.productCount || 0}
                        </span>
                    </Link>
                ))}
            </div>

            {/* Specification/tag chips */}
            {chipTags.length > 0 && (
                <div className="mb-2 flex min-h-8 flex-wrap items-center justify-center gap-1 border border-slate-200 bg-white px-2 py-1">
                    {chipTags.map((t) => (
                        <button
                            key={t.name}
                            onClick={() => toggleTag(t.name)}
                            aria-pressed={activeTags.includes(t.name)}
                            className={`inline-flex items-center gap-1 border px-2 py-1 text-xs capitalize transition-colors ${
                                activeTags.includes(t.name)
                                    ? "border-emerald-600 bg-emerald-600 text-white"
                                    : "border-slate-300 bg-white text-slate-700 hover:border-emerald-500 hover:text-emerald-700"
                            }`}
                        >
                            <span>{t.name}</span>
                            <span className={`text-[10px] ${activeTags.includes(t.name) ? "text-white/80" : "text-slate-500"}`}>
                                {t.count || 0}
                            </span>
                        </button>
                    ))}
                </div>
            )}

            <div className="grid items-start gap-3 lg:grid-cols-[194px_minmax(0,1fr)]">
                <div className="hidden lg:block">{filterSidebar}</div>
                <div className="min-w-0 flex-1">
                    <div className="mb-2 flex flex-col gap-3 border border-slate-200 bg-white px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between">
                        <div className="flex min-w-0 items-center gap-2">
                            <CategoryIcon category={{ name: categoryName || slug, slug }} size={26} />
                            <h1 className="text-lg font-bold text-slate-900">
                                {categoryName || slug} Price in Bangladesh
                            </h1>
                            <span className="shrink-0 text-xs text-slate-500">
                                ({totalProducts} Products found)
                            </span>
                        </div>

                        <div className="flex flex-wrap items-center justify-end gap-2">
                            <label className="flex items-center gap-1.5 text-xs text-slate-700">
                                Show
                                <select
                                    aria-label="Items per page"
                                    value={itemsPerPage}
                                    onChange={handleItemsPerPageChange}
                                    className="rounded-sm border border-slate-300 bg-white px-2 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
                                >
                                    {[20, 40, 60, 80, 100].map((count) => (
                                        <option key={count} value={count}>{count}</option>
                                    ))}
                                </select>
                            </label>
                            <label className="flex items-center gap-1.5 text-xs font-medium text-slate-700">
                                Sort By:
                                <select
                                    aria-label="Sort products"
                                    value={sort}
                                    onChange={handleSortChange}
                                    className="min-w-40 rounded-sm border border-slate-300 bg-white px-2.5 py-1.5 text-xs focus:border-emerald-500 focus:outline-none"
                                >
                                    <option value="">Customized</option>
                                    <option value="price_asc">Low to High (Price)</option>
                                    <option value="price_desc">High to Low (Price)</option>
                                    <option value="newest">Display newest items first</option>
                                </select>
                            </label>
                            <div className="flex items-center gap-1 border-l border-slate-200 pl-2">
                                <button
                                    type="button"
                                    onClick={() => setViewMode("grid")}
                                    aria-label="Grid view"
                                    aria-pressed={viewMode === "grid"}
                                    className={`rounded-sm p-1.5 ${viewMode === "grid" ? "text-emerald-700" : "text-slate-500 hover:text-slate-900"}`}
                                >
                                    <Grid2X2 size={17} />
                                </button>
                                <button
                                    type="button"
                                    onClick={() => setViewMode("list")}
                                    aria-label="List view"
                                    aria-pressed={viewMode === "list"}
                                    className={`rounded-sm p-1.5 ${viewMode === "list" ? "text-emerald-700" : "text-slate-500 hover:text-slate-900"}`}
                                >
                                    <List size={18} />
                                </button>
                            </div>
                        </div>
                    </div>

            <button
                type="button"
                onClick={() => setMobileFiltersOpen((open) => !open)}
                className="mb-3 inline-flex min-h-9 items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-3 text-sm font-semibold text-emerald-800 shadow-sm transition hover:bg-emerald-100 lg:hidden"
                aria-expanded={mobileFiltersOpen}
            >
                Filter By {hasActiveFilters ? "•" : ""}
            </button>
            {/* Products Grid */}
            {loading ? (
                <p className="text-center py-10">Loading...</p>
            ) : products.length === 0 ? (
                <p className="text-center py-10">No products found.</p>
            ) : (
                <div className={viewMode === "grid" ? "grid grid-cols-2 gap-2 md:grid-cols-4 xl:grid-cols-5" : "flex flex-col gap-2"}>
                    {products.map((p) => {
                        const highlights = highlightsOf(p);
                        return (
                            <Link
                                key={p._id}
                                to={`/product/${p.slug}`}
                                className={`relative group overflow-hidden border border-slate-200 bg-white hover:shadow-md ${
                                    viewMode === "grid"
                                        ? "flex flex-col rounded-sm p-2.5"
                                        : "flex flex-row items-start gap-3 rounded-sm p-3"
                                }`}
                            >
                                <div className={`relative overflow-hidden ${viewMode === "grid" ? "w-full" : "w-36 shrink-0 sm:w-44"}`}>
                                    {imageOf(p) ? (
                                        <ProductImage
                                          src={imageOf(p)}
                                          alt={p.name}
                                          categorySlug={p.category?.slug || ""}
                                          categoryName={p.category?.name || ""}
                                          width={viewMode === "grid" ? "100%" : "96"}
                                          height={viewMode === "grid" ? "160" : "128"}
                                        />
                                    ) : (
                                        <div className={`w-full bg-slate-50 ${viewMode === "grid" ? "h-40" : "h-32"}`} />
                                    )}
                                    <ProductActions productId={p._id} />
                                </div>
                                <div className={`min-w-0 ${viewMode === "grid" ? "flex flex-1 flex-col" : "flex-1"}`}>
                                    <p className="mt-2 line-clamp-2 min-h-10 text-sm font-semibold">{p.name}</p>
                                    {highlights.length > 0 && (
                                        <ul className="mt-1 mb-2 list-inside list-disc space-y-0.5 text-xs text-slate-600">
                                            {highlights.map(([label, value]) => (
                                                <li key={label} className="line-clamp-1">
                                                    <span className="font-medium">{label}:</span> {value}
                                                </li>
                                            ))}
                                        </ul>
                                    )}
                                    <p className="mt-auto pt-2 font-bold text-slate-900">
                                        Tk {(p.finalPrice ?? p.price)?.toLocaleString("en-US")}
                                    </p>
                                </div>
                            </Link>
                        );
                    })}
                </div>
            )}
            {!loading && totalPages > 1 && (
                <nav
                    aria-label="Product pagination"
                    className="mt-6 flex flex-wrap items-center justify-center gap-1.5"
                >
                    <button
                        type="button"
                        onClick={() => goToPage(page - 1)}
                        disabled={page <= 1}
                        className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        Previous
                    </button>
                    {firstVisiblePage > 1 && (
                        <>
                            <button
                                type="button"
                                onClick={() => goToPage(1)}
                                className="rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50"
                            >
                                1
                            </button>
                            {firstVisiblePage > 2 && <span className="px-1 text-slate-400" aria-hidden="true">…</span>}
                        </>
                    )}
                    {visiblePages.map((pageNumber) => (
                        <button
                            key={pageNumber}
                            type="button"
                            onClick={() => goToPage(pageNumber)}
                            aria-current={pageNumber === page ? "page" : undefined}
                            className={`rounded-md border px-3.5 py-2 text-sm font-semibold transition ${
                                pageNumber === page
                                    ? "border-emerald-600 bg-emerald-600 text-white shadow-sm"
                                    : "border-slate-200 bg-white text-slate-700 hover:border-emerald-300 hover:bg-emerald-50"
                            }`}
                        >
                            {pageNumber}
                        </button>
                    ))}
                    {visiblePages[visiblePages.length - 1] < totalPages && (
                        <>
                            {visiblePages[visiblePages.length - 1] < totalPages - 1
                                && <span className="px-1 text-slate-400" aria-hidden="true">…</span>}
                            <button
                                type="button"
                                onClick={() => goToPage(totalPages)}
                                className="rounded-md border border-slate-200 bg-white px-3.5 py-2 text-sm font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50"
                            >
                                {totalPages}
                            </button>
                        </>
                    )}
                    <button
                        type="button"
                        onClick={() => goToPage(page + 1)}
                        disabled={page >= totalPages}
                        className="rounded-md border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-emerald-300 hover:bg-emerald-50 disabled:cursor-not-allowed disabled:opacity-40"
                    >
                        Next
                    </button>
                </nav>
            )}
                </div>
            </div>
            <BuyingGuide key={slug} category={{ slug, name: categoryName || slug }} />
            <DynamicPriceTable key={slug} categoryName={categoryName || slug} categorySlug={slug} />
            {mobileFiltersOpen && (
                <div className="fixed inset-0 z-[60] lg:hidden">
                    <button
                        type="button"
                        aria-label="Close filters"
                        className="absolute inset-0 bg-slate-950/40"
                        onClick={() => setMobileFiltersOpen(false)}
                    />
                    <div className="absolute inset-y-0 left-0 w-[min(88vw,320px)] overflow-y-auto bg-slate-50 shadow-2xl">
                        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-200 bg-white px-3 py-2">
                            <span className="text-sm font-bold text-slate-800">Filter By</span>
                            <button
                                type="button"
                                onClick={() => setMobileFiltersOpen(false)}
                                className="rounded-md px-2 py-1 text-sm font-semibold text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                            >
                                Close
                            </button>
                        </div>
                        {filterSidebar}
                    </div>
                </div>
            )}
        </div>
    );
};

export default Category;
