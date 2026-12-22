import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import API from "../services/api";
import ProductActions from "./product/ProductActions";
import ProductImage from "./product/ProductImage";

const Collections = () => {
    const [items, setItems] = useState([]);

    useEffect(() => {
        const fetchCollections = async () => {
            try {
                const response = await API.get("/products/collections", { params: { limit: 12 } });
                setItems(response.data?.data || []);
            } catch (error) {
                setItems([]);
                console.error("Error fetching collections:", error);
            }
        };
        fetchCollections();
    }, []);

    const imageOf = (p) => (typeof p.image === "string" ? p.image : p.image?.url);

    if (!items.length) return null;

    return (
        <section className="mx-auto max-w-7xl px-4 py-5 sm:px-6 lg:px-8">
            <div className="mb-4 flex items-end justify-between gap-3 border-b border-slate-200 pb-3">
                <div>
                    <h2 className="text-lg font-bold tracking-tight text-slate-900 sm:text-xl">Collections</h2>
                </div>
            </div>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                {items.map(({ category, product }) => (
                    <Link
                        key={category._id}
                        to={`/product/${product.slug}`}
                        className="store-grid-card group relative min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white p-3 text-center shadow-sm hover:border-emerald-200 hover:shadow-md"
                    >
                        <div className="relative aspect-square w-full overflow-hidden rounded-lg bg-slate-50 p-2">
                            {imageOf(product) && (
                                <ProductImage
                                  src={imageOf(product)}
                                  alt={product.name}
                                  categorySlug={product.category?.slug || ""}
                                  categoryName={product.category?.name || ""}
                                  width="100%"
                                  height="100%"
                                />
                            )}
                            <ProductActions productId={product._id} />
                        </div>

                        <p className="mt-3 text-[10px] font-semibold uppercase tracking-wider text-emerald-700">{category.name}</p>
                        <p className="mt-1 line-clamp-2 min-h-9 text-xs font-medium leading-4 text-slate-700">{product.name}</p>
                        <p className="mt-2 text-sm font-bold text-slate-900">Tk {product.finalPrice?.toLocaleString("en-US")}</p>
                        {product.discountPercent > 0 && (
                            <p className="mt-1 text-[11px] font-semibold text-emerald-700">Save {product.discountPercent}%</p>
                        )}
                    </Link>
                ))}
            </div>
        </section>
    );
};

export default Collections;