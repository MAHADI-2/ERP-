import { useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ArrowRight, BadgeCheck, CreditCard, Headphones, Truck } from "lucide-react";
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
        image: "https://image.alza.cz/products/SAMO0253ax/SAMO0253ax.jpg",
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
        image: "https://cdn.nieuwemobiel.nl/products/xiaomi/xiaomi-redmi-note-13-pro-5g-f26f8bb3.webp",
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
        image: "https://upload.wikimedia.org/wikipedia/commons/9/94/Samsung_Galaxy_A15_5G_2024_(1).jpg",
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
        image: "https://upload.wikimedia.org/wikipedia/commons/e/e5/Samsung_Galaxy_S24_01.jpg",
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
        image: "https://snr-2019-presskits-production.s3.amazonaws.com/samsung_galaxy_a35_5g_now_available_in_the_us_offering_awesome_mobile_experiences_to_everyone/images/samsung-galaxy-a35-5g-awesomelilac-back.jpg",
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
        image: "https://www.apple.com/newsroom/images/2023/09/apple-unveils-iphone-15-pro-and-iphone-15-pro-max/article/Apple-iPhone-15-Pro-lineup-hero-230912_Full-Bleed-Image.jpg.large.jpg",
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
        image: "https://cdn.nieuwemobiel.nl/products/oneplus/oneplus-nord-ce4-lite-5g-45757403.webp",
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
        image: "https://cdn.nieuwemobiel.nl/products/realme/realme-c67-baff0e66.webp",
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

const ProductImage = ({ src, alt, color, accent }) => {
    const [failed, setFailed] = useState(false);
    if (failed || !src) return <ProductPhoneArt color={color} accent={accent} />;
    return (
        <img
            src={src}
            alt={alt}
            className="h-44 w-full object-contain p-1"
            onError={() => setFailed(true)}
        />
    );
};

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
            <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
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
                                <ProductImage src={product.image} alt={product.name} color={product.color} accent={product.accent} />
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
        <div className="min-h-screen bg-slate-50">
            <ErrorBoundary>
                <Hero />
            </ErrorBoundary>
            <h1 className="sr-only">ECOM — laptops, phones, computers and accessories</h1>

            <section aria-label="Shopping benefits" className="mx-auto grid max-w-7xl grid-cols-2 gap-3 px-4 pb-6 sm:px-6 lg:grid-cols-4 lg:px-8">
                {[
                    { icon: BadgeCheck, title: "Genuine products", detail: "Shop with confidence" },
                    { icon: CreditCard, title: "Flexible payment", detail: "EMI options available" },
                    { icon: Truck, title: "Delivery support", detail: "Across Bangladesh" },
                    { icon: Headphones, title: "Need help?", detail: "Call 123456" },
                ].map(({ icon: Icon, title, detail }) => (
                    <div key={title} className="flex min-h-[76px] items-center gap-3 rounded-xl border border-slate-200/80 bg-white px-3 py-3 shadow-sm sm:px-4">
                        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-700">
                            <Icon className="h-5 w-5" />
                        </span>
                        <span className="min-w-0">
                            <span className="block truncate text-xs font-semibold text-slate-800 sm:text-sm">{title}</span>
                            <span className="mt-0.5 block truncate text-[11px] text-slate-500 sm:text-xs">{detail}</span>
                        </span>
                    </div>
                ))}
            </section>

            <ErrorBoundary>
                <TopCategories />
            </ErrorBoundary>
            <ErrorBoundary>
                <Collections />
            </ErrorBoundary>

            {/* Always-visible featured products (static catalog) */}
            <section className="px-4 py-6 sm:px-6 lg:px-8">
                <div className="mx-auto max-w-7xl">
                    <div className="mb-5 flex items-end justify-between gap-4 border-b border-slate-200 pb-3">
                        <div>
                            <h2 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">Featured Products</h2>
                        </div>
                        <Link to="/category/mobile" className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700 hover:text-emerald-800 sm:text-sm">View all <ArrowRight className="h-4 w-4" /></Link>
                    </div>
                    <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2 sm:gap-4 lg:grid-cols-4">
                        {catalog.map((product) => (
                            <Link
                                key={product.id}
                                to={`/category/${product.category}`}
                                className="store-grid-card group block rounded-xl border border-slate-200 bg-white p-3 shadow-sm hover:border-emerald-200 hover:shadow-md sm:p-4"
                            >
                                <ProductImage src={product.image} alt={product.name} color={product.color} accent={product.accent} />
                                <div className="mt-3">
                                    <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">{product.brand}</p>
                                    <h3 className="mt-1 line-clamp-2 min-h-10 text-sm font-semibold leading-5 text-slate-800">{product.name}</h3>
                                </div>
                                <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3">
                                    <span className="text-base font-bold text-slate-900">Tk {product.price.toLocaleString("en-US")}</span>
                                    <span className="text-[11px] font-medium text-emerald-700 transition group-hover:translate-x-0.5">View <ArrowRight className="ml-1 inline h-3.5 w-3.5" /></span>
                                </div>
                            </Link>
                        ))}
                    </div>
                </div>
            </section>

            {/* API-enhanced sections (progressive enhancement, never breaks layout) */}
            <ErrorBoundary>
                <TopBrand />
            </ErrorBoundary>

            <Content />
        </div>
    );
};

export default HomePage;
