import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import API from "../services/api";
import ProductActions from "./product/ProductActions";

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
        <div className="max-w-7xl mx-auto px-4 py-6">
            <h2 className="inline-block bg-black text-white text-sm font-bold px-4 py-1 mb-3">Collections</h2>
            <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
                {items.map(({ category, product }) => (
                    <Link
                        key={category._id}
                        to={`/product/${product.slug}`}
                        // ২. কার্ডের মূল কন্টেইনারে 'relative' এবং 'group' ক্লাসটি নিশ্চিত করা হয়েছে
                        className="relative group bg-white p-3 text-center hover:shadow-lg transition overflow-hidden"
                    >
                        {/* ৩. ইমেজ এবং হোভার আইকন প্যানেল ধারণ করার জন্য একটি relative র‍্যাপার দেওয়া হলো */}
                        <div className="relative w-full h-40">
                            {imageOf(product) && (
                                <img src={imageOf(product)} alt={product.name} className="w-full h-full object-contain" />
                            )}
                            <ProductActions productId={product._id} />
                        </div>

                        <p className="font-bold text-sm mt-2">{category.name}</p>
                        <p className="text-xs line-clamp-2">{product.name}</p>
                        <p className="text-sm font-semibold mt-1">Tk {product.finalPrice?.toLocaleString("en-US")}</p>
                        {product.discountPercent > 0 && (
                            <p className="text-xs text-purple-700 font-medium">Save {product.discountPercent}%</p>
                        )}
                    </Link>
                ))}
            </div>
        </div>
    );
};

export default Collections;