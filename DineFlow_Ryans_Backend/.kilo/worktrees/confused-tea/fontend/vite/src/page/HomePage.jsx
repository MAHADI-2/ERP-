import { useMemo } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Hero from "../componant/Hero";
import TopCategories from "../componant/TopCategories";
import Collections from "../componant/Collections";
import TopBrand from "../componant/TopBrand";
import Content from "../componant/Content";
import ErrorBoundary from "../componant/ErrorBoundary";

const catalog = [
    {
        id: 1,
        name: "Samsung Galaxy S23 FE 6GB 128GB",
        brand: "Samsung",
        price: 69000,
        display: "6.4 inch Dynamic AMOLED",
        chip: "Exynos 2200",
        battery: "4500mAh",
        camera: "50MP",
        color: "linear-gradient(135deg, #c4b5fd 0%, #7c3aed 100%)",
        accent: "#7c3aed",
        category: "mobile",
    },
    {
        id: 2,
        name: "Xiaomi Redmi Note 13 Pro 5G 8GB 256GB",
        brand: "Xiaomi",
        price: 45500,
        display: "6.67 inch AMOLED",
        chip: "Snapdragon 7s Gen 2",
        battery: "5100mAh",
        camera: "200MP",
        color: "linear-gradient(135deg, #0f172a 0%, #1f2937 100%)",
        accent: "#0f172a",
        category: "mobile",
    },
    {
        id: 3,
        name: "Samsung Galaxy A15 8GB 256GB",
        brand: "Samsung",
        price: 27500,
        display: "6.5 inch Super AMOLED",
        chip: "MediaTek Helio G99",
        battery: "5000mAh",
        camera: "50MP",
        color: "linear-gradient(135deg, #fef3c7 0%, #facc15 100%)",
        accent: "#facc15",
        category: "mobile",
    },
    {
        id: 4,
        name: "Samsung Galaxy S24 8GB 256GB",
        brand: "Samsung",
        price: 109000,
        display: "6.2 inch Dynamic AMOLED",
        chip: "Exynos 2400",
        battery: "4000mAh",
        camera: "50MP",
        color: "linear-gradient(135deg, #dbeafe 0%, #60a5fa 100%)",
        accent: "#60a5fa",
        category: "mobile",
    },
    {
        id: 5,
        name: "Samsung Galaxy A35 5G 8GB 256GB",
        brand: "Samsung",
        price: 50000,
        display: "6.6 inch Super AMOLED",
        chip: "Exynos 1380",
        battery: "5000mAh",
        camera: "50MP",
        color: "linear-gradient(135deg, #e2e8f0 0%, #94a3b8 100%)",
        accent: "#94a3b8",
        category: "mobile",
    },
    {
        id: 6,
        name: "iPhone 15 Pro Max 256GB",
        brand: "Apple",
        price: 189000,
        display: "6.7 inch OLED",
        chip: "A17 Pro",
        battery: "4422mAh",
        camera: "48MP",
        color: "linear-gradient(135deg, #d1fae5 0%, #10b981 100%)",
        accent: "#10b981",
        category: "mobile",
    },
    {
        id: 7,
        name: "OnePlus Nord CE 4 Lite 5G",
        brand: "OnePlus",
        price: 37500,
        display: "6.67 inch AMOLED",
        chip: "Snapdragon 695",
        battery: "5500mAh",
        camera: "50MP",
        color: "linear-gradient(135deg, #fecdd3 0%, #f43f5e 100%)",
        accent: "#f43f5e",
        category: "mobile",
    },
    {
        id: 8,
        name: "Realme C67 8GB 256GB",
        brand: "Realme",
        price: 29500,
        display: "6.7 inch LCD",
        chip: "MediaTek Helio G85",
        battery: "5000mAh",
        camera: "108MP",
        color: "linear-gradient(135deg, #f5d0fe 0%, #d946ef 100%)",
        accent: "#d946ef",
        category: "mobile",
    },
];

const shownFilters = ["Samsung", "Xiaomi", "Apple", "OnePlus", "Realme", "Mobile"];

const ProductPhoneArt = ({ color, accent }) => (
    <div className="relative flex h-44 w-full items-center justify-center overflow-hidden rounded-[1.5rem] bg-gradient-to-b from-slate-100 via-slate-50 to-slate-100">
        <div className="absolute left-1/2 top-1/2 h-32 w-20 -translate-x-1/2 -translate-y-1/2 rounded-[2rem] border-[3px] border-white/70 bg-slate-800/90 p-2 shadow-[0_12px_30px_rgba(15,23,42,0.18)]">
            <div
                className="relative h-full w-full overflow-hidden rounded-[1.5rem] border border-slate-200/70"
                style={{ background: color }}
            >
                <div className="absolute inset-x-3 top-2 h-1.5 rounded-full bg-white/40" />
                <div className="absolute inset-x-3 bottom-3 h-7 rounded-full bg-slate-900/10" />
                <div className="absolute left-1/2 top-1/2 h-16 w-10 -translate-x-1/2 -translate-y-1/2 rounded-[1.4rem] bg-white/10 shadow-inner" />
                <div className="absolute bottom-5 left-1/2 h-3 w-3 -translate-x-1/2 rounded-full border-2 border-white/60" style={{ background: accent }} />
            </div>
        </div>
        <div className="absolute inset-x-5 bottom-2 h-4 rounded-full bg-slate-200/80 blur-md" />
    </div>
);

const HomePage = () => {
    const navigate = useNavigate();
    const [searchParams] = useSearchParams();
    const searchTerm = (searchParams.get("search") || "").trim().toLowerCase();

    const filteredProducts = useMemo(() => {
        if (!searchTerm) return [];
        return catalog.filter((product) => {
            const haystack = [product.name, product.brand, product.category, product.display, product.chip, product.camera]
                .join(" ")
                .toLowerCase();
            return haystack.includes(searchTerm);
        });
    }, [searchTerm]);

    if (searchTerm) {
        return (
            <div className="mx-auto max-w-7xl px-4 py-6">
                <div className="mb-5 flex flex-wrap items-center gap-2">
                    {shownFilters.map((item) => (
                        <button
                            key={item}
                            type="button"
                            onClick={() => navigate(`/?search=${encodeURIComponent(item)}`)}
                            className="rounded-full border border-emerald-200 bg-white px-3 py-1.5 text-sm font-medium text-slate-700 shadow-sm transition hover:border-emerald-400 hover:text-emerald-700"
                        >
                            {item}
                        </button>
                    ))}
                </div>
                <div className="mb-5 flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm md:flex-row md:items-center md:justify-between">
                    <div>
                        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-emerald-600">Search Results</p>
                        <h1 className="text-2xl font-black text-slate-900">{filteredProducts.length} product(s) for “{searchTerm}”</h1>
                    </div>
                    <Link to="/category/mobile" className="inline-flex items-center justify-center rounded-full bg-emerald-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-emerald-700">
                        View category
                    </Link>
                </div>
                {filteredProducts.length === 0 ? (
                    <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-12 text-center">
                        <p className="text-lg font-semibold text-slate-800">No product found</p>
                        <p className="mt-2 text-sm text-slate-500">Try searching for Samsung, Xiaomi, Apple, or mobile.</p>
                    </div>
                ) : (
                    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
                        {filteredProducts.map((product) => (
                            <Link
                                key={product.id}
                                to={`/category/${product.category}`}
                                className="group flex flex-col rounded-2xl border border-slate-200 bg-white p-3 shadow-sm transition hover:-translate-y-1 hover:shadow-lg"
                            >
                                <ProductPhoneArt color={product.color} accent={product.accent} />
                                <div className="mt-3 flex-1">
                                    <h2 className="line-clamp-2 min-h-[44px] text-base font-bold text-slate-900">{product.name}</h2>
                                    <ul className="mt-2 space-y-1 text-xs text-slate-600">
                                        <li>{product.display}</li>
                                        <li>Chipset: {product.chip}</li>
                                        <li>Battery: {product.battery}</li>
                                        <li>Rear Camera: {product.camera}</li>
                                    </ul>
                                </div>
                                <div className="mt-4 border-t border-slate-100 pt-3">
                                    <p className="text-2xl font-black text-slate-900">Tk {product.price.toLocaleString("en-US")}</p>
                                </div>
                            </Link>
                        ))}
                    </div>
                )}
            </div>
        );
    }

    // Homepage: guaranteed visible content (static catalog + Content) always renders.
    // API-driven sections are progressive enhancements wrapped in ErrorBoundary.
    return (
        <div className="min-h-screen">
            {/* Always-visible hero banner (no API dependency) */}
            <section className="bg-[#0b132b] text-white py-10 px-4 sm:px-6 lg:px-8">
                <div className="max-w-7xl mx-auto grid grid-cols-1 lg:grid-cols-2 gap-8 items-center">
                    <div>
                        <span className="inline-block px-3 py-1 bg-emerald-500/20 text-emerald-400 text-xs font-bold rounded-full mb-4 uppercase tracking-wider">
                            New Arrivals
                        </span>
                        <h1 className="text-4xl md:text-5xl font-black leading-tight mb-6">
                            Bangladesh's Largest Tech Retailer
                        </h1>
                        <p className="text-slate-300 text-lg mb-8 max-w-xl leading-relaxed">
                            Genuine laptops, mobiles, PCs, and accessories with EMI, cash on delivery, and dependable after-sales support across 20+ branches nationwide.
                        </p>
                        <div className="flex flex-col sm:flex-row gap-3">
                            <Link to="/category/mobile" className="inline-flex items-center justify-center px-6 py-3 bg-emerald-600 text-white rounded-xl font-semibold text-sm hover:bg-emerald-700 transition">
                                Shop All Products
                            </Link>
                            <a href="tel:16810" className="inline-flex items-center justify-center px-6 py-3 border border-white/20 text-white rounded-xl font-semibold text-sm hover:bg-white/10 transition">
                                Call 16810
                            </a>
                        </div>
                    </div>
                    <div className="flex justify-center">
                        <div className="relative h-64 w-full max-w-md rounded-2xl bg-gradient-to-b from-slate-900 to-slate-800 border border-white/10 p-4 shadow-2xl overflow-hidden">
                            <ProductPhoneArt color="linear-gradient(135deg, #c4b5fd 0%, #7c3aed 100%)" accent="#7c3aed" />
                            <div className="absolute bottom-4 left-4 right-4 bg-white/10 backdrop-blur p-4 rounded-xl border border-white/20">
                                <h3 className="font-bold text-white mb-1">Samsung Galaxy S23 FE</h3>
                                <p className="text-emerald-400 font-bold text-lg">Tk 69,000</p>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Always-visible featured products (static catalog) */}
            <section className="py-12 px-4 sm:px-6 lg:px-8 bg-slate-50/30">
                <div className="max-w-7xl mx-auto">
                    <div className="flex items-center justify-between mb-8">
                        <h2 className="text-2xl font-bold text-slate-900">Featured Products</h2>
                        <Link to="/category/mobile" className="text-sm font-semibold text-emerald-600 hover:text-emerald-700">View all &rarr;</Link>
                    </div>
                    <div className="grid grid-cols-1 gap-4 min-[420px]:grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 sm:gap-6">
                        {catalog.map((product) => (
                            <Link
                                key={product.id}
                                to={`/category/${product.category}`}
                                className="group block rounded-2xl border border-slate-200 bg-white p-4 shadow-sm transition hover:-translate-y-1 hover:shadow-md"
                            >
                                <ProductPhoneArt color={product.color} accent={product.accent} />
                                <div className="mt-4">
                                    <h3 className="line-clamp-1 font-bold text-slate-900">{product.name}</h3>
                                    <p className="mt-1 text-xs text-slate-500">{product.brand} &middot; {product.category}</p>
                                </div>
                                <div className="mt-4 border-t border-slate-100 pt-3 flex items-baseline gap-2">
                                    <span className="text-xl font-black text-slate-900">Tk {product.price.toLocaleString("en-US")}</span>
                                </div>
                            </Link>
                        ))}
                    </div>
                </div>
            </section>

            {/* API-enhanced sections (progressive enhancement, never breaks layout) */}
            <ErrorBoundary>
                <Hero />
            </ErrorBoundary>
            <ErrorBoundary>
                <TopCategories />
            </ErrorBoundary>
            <ErrorBoundary>
                <Collections />
            </ErrorBoundary>
            <ErrorBoundary>
                <TopBrand />
            </ErrorBoundary>

            <Content />
        </div>
    );
};

export default HomePage;
