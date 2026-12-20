import { useState, useEffect, useCallback } from "react";
import { Link, useParams, useLocation } from "react-router-dom";
import API from "../services/api";
import ProductCard from "../componant/product/ProductCard";
import Toast from "../componant/product/Toast";

const RELATED_PRODUCTS_PAGE_SIZE = 6;

export default function RelatedProductsPage() {
  const { slug } = useParams();
  const location = useLocation();
  const [product, setProduct] = useState(null);
  const [relatedProducts, setRelatedProducts] = useState([]);
  const [visibleCount, setVisibleCount] = useState(RELATED_PRODUCTS_PAGE_SIZE);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState(null);

  const fetchProduct = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      const response = await API.get(`/products/${slug}`);
      const data = response.data.data;
      setProduct(data);
      setRelatedProducts(data.related || []);
      setVisibleCount(RELATED_PRODUCTS_PAGE_SIZE);
    } catch (err) {
      if (err.response && err.response.status === 404) {
        setNotFound(true);
      } else {
        setError(err.message || "Failed to load related products");
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    const state = location.state || {};
    if (state.relatedProducts && Array.isArray(state.relatedProducts) && state.relatedProducts.length > 0) {
      setRelatedProducts(state.relatedProducts);
      setProduct(state.product || null);
      setVisibleCount(RELATED_PRODUCTS_PAGE_SIZE);
      setLoading(false);
    } else {
      fetchProduct();
    }
  }, [location.state, fetchProduct]);

  const truncate = (str, n = 28) => (str && str.length > n ? str.slice(0, n) + "..." : str);
  const category = product?.category || (location.state?.product?.category) || {};

  if (notFound) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <Toast message="Related products not found" type="error" />
        <h1 className="text-2xl font-bold text-slate-900 mb-2">Related products not found</h1>
        <p className="text-slate-600 mb-6">The related products you are looking for do not exist.</p>
        <Link to="/" className="bg-emerald-500 text-white px-5 py-2 rounded hover:bg-emerald-600">
          Back to Home
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <p className="text-slate-600">Loading related products...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <Toast message={error} type="error" />
        <p className="text-slate-600 mb-4">We could not load related products.</p>
        <button onClick={fetchProduct} className="bg-emerald-500 text-white px-5 py-2 rounded hover:bg-emerald-600">
          Try again
        </button>
      </div>
    );
  }

  const displayName = product?.name || (location.state?.product?.name) || "this item";

  return (
    <div className="min-h-screen py-6">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <nav className="flex flex-wrap gap-1 text-xs text-slate-500 mb-6">
          <Link to="/" className="hover:text-emerald-600">Home</Link>
          <span className="text-slate-400">&gt;</span>
          {category.slug ? (
            <Link to={`/category/${category.slug}`} className="hover:text-emerald-600">{category.name}</Link>
          ) : (
            <span>{category.name}</span>
          )}
          <span className="text-slate-400">&gt;</span>
          <span className="font-medium text-slate-900 line-clamp-1">Related Products</span>
        </nav>

        <div className="mb-8">
          <div className="flex items-center gap-2">
            <span className="inline-block bg-[#0b132b] text-white text-xs font-bold px-3 py-1 rounded-l-lg rounded-r-3xl uppercase tracking-tight">
              Related Products
            </span>
          </div>
          <h1 className="mt-2 text-2xl font-bold text-slate-900 leading-tight">
            Related products for {truncate(displayName, 40)}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Browse complementary items for {displayName}.
          </p>
        </div>

        {relatedProducts.length === 0 ? (
          <div className="text-center py-16">
            <p className="text-slate-500">No related products available for this item.</p>
            {product?.slug && (
              <Link
                to={`/product/${product.slug}`}
                className="mt-4 inline-block bg-emerald-500 text-white px-5 py-2 rounded hover:bg-emerald-600"
              >
                View Product
              </Link>
            )}
          </div>
        ) : (
          <div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
              {relatedProducts.slice(0, visibleCount).map((rp) => (
                <ProductCard key={rp._id} p={rp} />
              ))}
            </div>
            {relatedProducts.length > RELATED_PRODUCTS_PAGE_SIZE && (
              <div className="flex justify-end mt-4 mb-2">
                <button
                  type="button"
                  onClick={() => {
                    setVisibleCount((count) =>
                      count >= relatedProducts.length
                        ? RELATED_PRODUCTS_PAGE_SIZE
                        : Math.min(count + RELATED_PRODUCTS_PAGE_SIZE, relatedProducts.length)
                    );
                  }}
                  className="text-sm font-medium text-emerald-600 hover:text-emerald-700 hover:underline cursor-pointer transition-all duration-300"
                >
                  {visibleCount >= relatedProducts.length ? "VIEW LESS" : "VIEW MORE"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
