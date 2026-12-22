import { useState, useEffect, useCallback } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import API from "../services/api";
import { useAuth } from "../context/AuthContext";
import { useLiveStore } from "../context/LiveStoreContext";
import Toast from "../componant/product/Toast";
import ProductCard from "../componant/product/ProductCard";
import ProductGallery from "../componant/product/ProductGallery";
import SpecsTab from "../componant/product/SpecsTab";
import DetailsTab from "../componant/product/DetailsTab";
import ErrorBoundary from "../componant/ErrorBoundary";
import QnATab from "../componant/product/QnATab";
import ReviewsTab from "../componant/product/ReviewsTab";
import SimilarProducts from "../componant/product/SimilarProducts";


const TOAST_DURATION = 4000;
const MAX_COMPARE = 4;
const RELATED_PRODUCTS_PAGE_SIZE = 6;

export default function ProductPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { userInfo } = useAuth();

  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [error, setError] = useState(null);

  const [reviews, setReviews] = useState([]);
  const [reviewsLoading, setReviewsLoading] = useState(false);
  const [reviewsError, setReviewsError] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [questionsLoading, setQuestionsLoading] = useState(false);
  const [questionsError, setQuestionsError] = useState(null);

  const [activeTab, setActiveTab] = useState("specs");
  const [qty, setQty] = useState(1);
  const [selectedVariant, setSelectedVariant] = useState(null);
  const [visibleCount, setVisibleCount] = useState(RELATED_PRODUCTS_PAGE_SIZE);
  const [toast, setToast] = useState(null);
  const [wishlistAdded, setWishlistAdded] = useState(false);

  const [reviewForm, setReviewForm] = useState({ rating: 0, title: "", comment: "" });
  const [reviewSubmitMsg, setReviewSubmitMsg] = useState(null);
  const [questionForm, setQuestionForm] = useState({ name: "", question: "" });
  const [questionSubmitMsg, setQuestionSubmitMsg] = useState(null);

  const token = userInfo?.token;
  const { cartCount, wishlistCount, setCart, setWishlist, setCompare } = useLiveStore();

  const showToast = (msg, type = "success") => {
    setToast({ msg, type });
    setTimeout(() => setToast(null), TOAST_DURATION);
  };

  const getCompareList = () => {
    try {
      return JSON.parse(localStorage.getItem("compareList") || "[]");
    } catch {
      return [];
    }
  };
  const saveCompareList = (list) => localStorage.setItem("compareList", JSON.stringify(list));

  const fetchProduct = useCallback(async () => {
    setLoading(true);
    setError(null);
    setNotFound(false);
    setVisibleCount(RELATED_PRODUCTS_PAGE_SIZE);
    try {
      const response = await API.get(`/products/${slug}`);
      setProduct(response.data.data);
      setWishlistAdded(false);
      setQty(1);
      setActiveTab("specs");
    } catch (err) {
      if (err.response && err.response.status === 404) {
        setNotFound(true);
      } else {
        setError(err.message || "Failed to load product");
      }
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    fetchProduct();
  }, [fetchProduct]);

  useEffect(() => {
    if (product) window.scrollTo(0, 0);
  }, [product]);

  useEffect(() => {
    if (!product) return;
    setReviewsLoading(true);
    setReviewsError(null);
    API.get(`/reviews/product/${product._id}`, { params: { page: 1, limit: 10 } })
      .then((res) => setReviews(res.data.reviews || []))
      .catch((err) => {
        setReviewsError(err.message || "Failed to load reviews");
        setReviews([]);
      })
      .finally(() => setReviewsLoading(false));
  }, [product]);

  useEffect(() => {
    if (!product) return;
    setQuestionsLoading(true);
    setQuestionsError(null);
    API.get(`/questions/product/${product._id}`)
      .then((res) => setQuestions(res.data.questions || []))
      .catch((err) => {
        setQuestionsError(err.message || "Failed to load questions");
        setQuestions([]);
      })
      .finally(() => setQuestionsLoading(false));
  }, [product]);

  const handleAddToCart = async () => {
    if (!token) { navigate(`/login?returnTo=/product/${slug}`); return; }
    if (!product) return;
    
    const selectedVariantId = selectedVariant?._id || null;
    
    // Check stock for selected variant
    const variant = product.variants?.find(v => v._id === selectedVariantId);
    const variantStock = variant ? variant.stock : (p.stock ?? 0);
    
    if (variantStock < qty) {
      showToast(`Only ${variantStock} in stock`, "error");
      return;
    }
    
    const nextCount = cartCount + qty;
    try {
      await setCart(nextCount, async () => {
        await API.post("/cart", { product: product._id, productVariant: selectedVariantId, qty });
      });
      showToast("Added to cart");
    } catch (err) {
      showToast(err.response?.data?.message || err.message || "Failed to add to cart", "error");
    }
  };

  const handleToggleWishlist = async () => {
    if (!token) { navigate(`/login?returnTo=/product/${slug}`); return; }
    try {
      const nextAdded = !wishlistAdded;
      const nextCount = wishlistCount + (nextAdded ? 1 : -1);
      await setWishlist(nextCount, async () => {
        const res = await API.post(`/wishlist/toggle/${product._id}`, {});
        const added = res.data.data && res.data.data.added !== undefined ? res.data.data.added : nextAdded;
        setWishlistAdded(added);
      });
      setWishlistAdded(nextAdded);
      showToast(nextAdded ? "Added to wishlist" : "Removed from wishlist");
    } catch (err) {
      showToast(err.response?.data?.message || err.message || "Failed to update wishlist", "error");
    }
  };

  const handleCompare = () => {
    const list = getCompareList();
    if (list.includes(product._id)) {
      const next = list.filter((id) => id !== product._id);
      setCompare(next);
      showToast("Removed from compare");
      return;
    }
    if (list.length >= MAX_COMPARE) {
      showToast(`Compare list is full (max ${MAX_COMPARE} items)`, "error");
      return;
    }
    setCompare([...list, product._id]);
    showToast("Added to compare");
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href).then(() => showToast("Link copied"));
  };

  const onChangeReviewForm = (field, value) => {
    setReviewForm((prev) => ({ ...prev, [field]: value }));
  };
  const onSetRating = (rating) => setReviewForm((prev) => ({ ...prev, rating }));
  const onSubmitReview = async (e) => {
    e.preventDefault();
    if (!token) { showToast("Please login first", "info"); return; }
    if (reviewForm.rating < 1) { showToast("Please select a rating", "error"); return; }
    try {
      await API.post("/reviews", { product: product._id, rating: reviewForm.rating, title: reviewForm.title, comment: reviewForm.comment });
      setReviewSubmitMsg({ type: "success", text: "Review submitted successfully" });
      setReviewForm({ rating: 0, title: "", comment: "" });
    } catch (err) {
      setReviewSubmitMsg({ type: "error", text: err.response?.data?.message || err.message || "Failed to submit review" });
    }
  };

  const onChangeQuestionForm = (field, value) => {
    setQuestionForm((prev) => ({ ...prev, [field]: value }));
  };
  const onSubmitQuestion = async (e) => {
    e.preventDefault();
    if (!token) { showToast("Please login first", "info"); return; }
    setQuestionSubmitMsg(null);
    try {
      await API.post("/questions", { product: product._id, name: questionForm.name, question: questionForm.question });
      setQuestionSubmitMsg({ type: "success", text: "Your question was submitted and will appear after it is answered" });
      setQuestionForm({ name: "", question: "" });
    } catch (err) {
      setQuestionSubmitMsg({ type: "error", text: err.response?.data?.message || err.message || "Failed to submit question" });
    }
  };

  const lowestEMI = product?.emiPlans?.length
    ? Math.min(...product.emiPlans.flatMap((b) => b.plans).map((p) => p.monthlyAmount))
    : null;

  const truncate = (str, n = 28) => (str && str.length > n ? str.slice(0, n) + "..." : str);

  if (notFound) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <Toast message="Product not found" type="error" />
        <h1 className="text-2xl font-bold text-slate-900 mb-2">Product not found</h1>
        <p className="text-slate-600 mb-6">The product you are looking for does not exist.</p>
        <Link to="/" className="bg-emerald-500 text-white px-5 py-2 rounded hover:bg-emerald-600">
          Back to Home
        </Link>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <p className="text-slate-600">Loading product...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="max-w-7xl mx-auto px-4 py-20 text-center">
        <Toast message={error} type="error" />
        <p className="text-slate-600 mb-4">We could not load this product.</p>
        <button onClick={fetchProduct} className="bg-emerald-500 text-white px-5 py-2 rounded hover:bg-emerald-600">
          Try again
        </button>
      </div>
    );
  }

  const p = product;
  const brand = p.brand || {};
  const category = p.category || {};

  return (
    <div className="min-h-screen py-6">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        {toast && <Toast message={toast.msg} type={toast.type} />}

        {/* Breadcrumb */}
        <nav className="flex flex-wrap gap-1 text-xs text-slate-500 mb-6">
          <Link to="/" className="hover:text-emerald-600">Home</Link>
          <span className="text-slate-400">&gt;</span>
          {category.slug ? (
            <Link to={`/category/${category.slug}`} className="hover:text-emerald-600">{category.name}</Link>
          ) : (
            <span>{category.name}</span>
          )}
          <span className="text-slate-400">&gt;</span>
          {brand.slug ? (
            <Link to={`/category/${category.slug}?brand=${brand.slug}`} className="hover:text-emerald-600">{brand.name}</Link>
          ) : (
            <span>{brand.name}</span>
          )}
          <span className="text-slate-400">&gt;</span>
          <span className="font-medium text-slate-900 line-clamp-1">{truncate(p.name)}</span>
        </nav>

        {/* Top: gallery + info */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8 mb-10 items-start">
          <div className="max-w-lg">
            <ProductGallery key={p._id} images={p.images} />
          </div>
          <div className="space-y-4">
            <div>
              <h1 className="text-2xl font-bold text-slate-900 leading-tight mb-1">{p.name}</h1>
              <p className="text-sm text-slate-500">Product ID: {p.productCode || p.sku || p.slug}</p>
              {brand.name && (
                <p className="text-sm text-emerald-600 font-medium hover:underline cursor-pointer">
                  {brand.name}
                </p>
              )}
            </div>

            {/* Price box */}
            <div className="border border-slate-200 rounded-xl p-4 bg-white">
              <p className="text-xs font-semibold text-slate-400 uppercase tracking-wider mb-2">Special Price</p>
              <p className="text-2xl lg:text-3xl font-bold text-slate-900">
                Tk {(p.finalPrice ?? p.price)?.toLocaleString("en-US")}
              </p>
              {p.discountPercent > 0 && (
                <div className="flex items-baseline gap-2 mt-1">
                  <span className="text-slate-400 line-through text-sm">Tk {p.price?.toLocaleString("en-US")}</span>
                  <span className="text-emerald-600 font-bold text-sm">Save {p.discountPercent}%</span>
                </div>
              )}
              {p.priceInsight?.isLowestPrice && (
                <span className="inline-flex items-center gap-1 mt-2 px-2 py-0.5 rounded text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-100">
                  Lowest price in 90 days
                </span>
              )}
              {p.emiAvailable && lowestEMI && (
                <p className="text-sm text-slate-600 mt-3">EMI starts from Tk {lowestEMI.toLocaleString("en-US")}/month</p>
              )}
              <span className={`inline-flex items-center gap-1 mt-3 px-2 py-0.5 rounded text-xs font-bold ${
                p.inStock ? "bg-emerald-50 text-emerald-700 border border-emerald-100" : "bg-red-50 text-red-700 border border-red-100"
              }`}>
                {p.inStock ? "In Stock" : "Out of Stock"}
              </span>
            </div>

            {/* Quick Overview */}
            <div>
              <h3 className="text-sm font-bold text-slate-900 mb-2">Quick Overview</h3>
              <ul className="list-disc list-inside text-sm text-slate-600 space-y-1">
                {Object.entries(p.specs || {}).slice(0, 8).map(([k, v]) => (
                  <li key={k} className="whitespace-pre-line">
                    <span className="font-semibold text-slate-900">{k}:</span> {v}
                  </li>
                ))}
              </ul>
            </div>

            {/* Actions */}
            <div className="border border-slate-200 rounded-xl p-4 bg-white">
              {/* Variant selector */}
              {product.variants && product.variants.length > 0 && (
                <div className="mb-4">
                  <h4 className="text-sm font-semibold text-slate-900 mb-3">Choose variant</h4>
                  <div className="grid grid-cols-2 gap-3">
                    {product.variants.map((v) => {
                      const isSelected = selectedVariant?._id === v._id;
                      const stock = v.stock ?? 0;
                      return (
                        <label
                          key={v._id}
                          onClick={() => setSelectedVariant(v)}
                          className={`flex items-center gap-2 rounded-lg border p-3 transition ${isSelected ? "border-emerald-400 bg-emerald-50 ring-2 ring-emerald-100" : "border-slate-200 hover:border-slate-300 hover:bg-slate-50"}`}
                        >
                          <input
                            type="radio"
                            name="variant"
                            value={v._id}
                            checked={isSelected}
                            onChange={() => setSelectedVariant(v)}
                            className="accent-emerald-600"
                          />
                          <div>
                            <p className="text-sm font-medium text-slate-900"> <span>{v.name}</span> </p>
                            <p className="text-xs text-slate-500">
                              {stock > 0 ? `${stock} in stock` : "Out of stock"}
                              {v.price && ` · Tk ${v.price.toLocaleString("en-US")}`}
                            </p>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>
              )}
              <div className="flex items-center gap-3 mb-4">
                <label className="text-sm font-semibold text-slate-700">Qty</label>
                <input
                  type="number"
                  min={1}
                  max={selectedVariant ? (selectedVariant.stock ?? 0) : (p.stock ?? 0)}
                  value={qty}
                  onChange={(e) => {
                    const max = selectedVariant ? (selectedVariant.stock ?? 0) : (p.stock ?? 0);
                    setQty(Math.max(1, Math.min(max, parseInt(e.target.value) || 1)));
                  }}
                  className="w-16 border border-slate-300 rounded px-2 py-2 text-sm focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div className="flex gap-2">
                <button
                  onClick={handleAddToCart}
                  disabled={!token || !p.inStock}
                  className={`flex-1 bg-emerald-500 text-white py-3 rounded-lg font-bold text-center hover:bg-emerald-600 disabled:opacity-50 disabled:cursor-not-allowed transition-colors ${!p.inStock ? "bg-slate-300 text-slate-500" : ""}`}
                >
                  {p.inStock ? "Add to Cart" : "Out of Stock"}
                </button>
                <button
                  onClick={handleCompare}
                  className="w-12 h-12 rounded-lg border border-slate-300 bg-white flex items-center justify-center text-slate-600 hover:bg-slate-50 transition"
                  title="Compare"
                >
                  vs
                </button>
                <button
                  onClick={handleToggleWishlist}
                  className={`w-12 h-12 rounded-lg bg-white flex items-center justify-center text-center transition-all ${wishlistAdded ? "bg-emerald-500 text-white" : "border border-slate-300 text-slate-600 hover:bg-emerald-50 hover:text-emerald-600"}`}
                  title={wishlistAdded ? "Remove from wishlist" : "Add to wishlist"}
                >
                  ♥
                </button>
              </div>

              {p.warrantyMonths && p.warrantyMonths > 0 && (
                <p className="mt-3 text-xs text-slate-500">{p.warrantyMonths} months warranty</p>
              )}

              {/* Share */}
              <div className="mt-4 flex items-center gap-2">
                <span className="text-xs font-semibold text-slate-400">Share:</span>
                <button
                  onClick={() => {
                    const text = `${p.name} - Tk ${p.finalPrice?.toLocaleString("en-US")}`;
                    window.open(`https://wa.me/?text=${encodeURIComponent(text + " " + window.location.href)}`, "_blank");
                  }}
                  className="w-8 h-8 rounded-full bg-green-600 flex items-center justify-center text-white text-xs hover:bg-green-700"
                >
                  WA
                </button>
                <button
                  onClick={() => {
                    const u = encodeURIComponent(window.location.href);
                    window.open(`https://www.facebook.com/sharer/sharer.php?u=${u}`, "_blank");
                  }}
                  className="w-8 h-8 rounded-full bg-blue-600 flex items-center justify-center text-white text-xs hover:bg-blue-700"
                >
                  f
                </button>
                <button
                  onClick={handleCopyLink}
                  className="w-8 h-8 rounded-full border border-slate-300 bg-white flex items-center justify-center text-slate-600 text-xs hover:bg-slate-50"
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002-2h2.581a1 1 0 00-.894-1.342l-4.242-4.243A1 1 0 007 2H9a2 2 0 012 2m0 0L8 5m-1.58 6.42L12 12m-3.16 3.16L8 12m-3.16 3.16L8 12m0 0l3.16 3.16M20 12l-3.16-3.16M20 12l3.16 3.16M20 12l3.16-3.16M20 12l-3.16 3.16" /></svg>
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Tabs */}
        <div className="border-b border-slate-200 mb-8">
          <div className="flex border-b border-slate-200 -mb-px">
            {["specs", "details", "qa", "review"].map((key) => {
              const label = { specs: "Specifications", details: "Details", qa: "Q&A", review: "Review" }[key];
              const active = activeTab === key;
              return (
                <button
                  key={key}
                  onClick={() => setActiveTab(key)}
                  className={`-mb-px py-3 px-4 text-sm font-medium border-b-2 ${
                    active
                      ? "border-black text-black"
                      : "border-transparent text-slate-500 hover:text-slate-700 hover:border-slate-300"
                  }`}
                >
                  {label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Main + Sidebar */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
          <main className="lg:col-span-9 space-y-6">
            {activeTab === "specs" && <SpecsTab specs={p.specs} specifications={p.specifications} />}
            {activeTab === "details" && (
              <DetailsTab name={p.name} shortDescription={p.shortDescription} description={p.description} />
            )}
            {activeTab === "qa" && (
              <ErrorBoundary fallback={<p className="text-center py-6 text-red-600">Q&A section failed to load. Please refresh.</p>}>
                <QnATab
                  productId={p._id}
                  questions={questions}
                  questionsLoading={questionsLoading}
                  questionsError={questionsError}
                  questionSubmitMsg={questionSubmitMsg}
                  questionForm={questionForm}
                  onChangeQuestionForm={onChangeQuestionForm}
                  onSubmitQuestion={onSubmitQuestion}
                  token={token}
                />
              </ErrorBoundary>
            )}
            {activeTab === "review" && (
              <ErrorBoundary fallback={<p className="text-center py-6 text-red-600">Review section failed to load. Please refresh.</p>}>
                <ReviewsTab
                  product={p}
                  reviews={reviews}
                  reviewsLoading={reviewsLoading}
                  reviewsError={reviewsError}
                  reviewSubmitMsg={reviewSubmitMsg}
                  reviewForm={reviewForm}
                  onChangeReviewForm={onChangeReviewForm}
                  onSetRating={onSetRating}
                  onSubmitReview={onSubmitReview}
                  token={token}
                />
              </ErrorBoundary>
            )}
          </main>

          <aside className="lg:col-span-3 space-y-6">
            <SimilarProducts products={p.similar} categorySlug={category.slug} />
          </aside>
        </div>

        {/* Bottom: Related Products grid */}
        {p.related?.length > 0 && (
          <div className="mt-12">
            <div className="flex items-center justify-between mb-4">
              <span className="inline-block bg-[#0b132b] text-white text-xs font-bold px-3 py-1 rounded-l-lg rounded-r-3xl uppercase tracking-tight">
                Related Products
              </span>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
              {p.related.slice(0, visibleCount).map((rp) => (
                <ProductCard key={rp._id} p={rp} />
              ))}
            </div>
            {p.related.length > RELATED_PRODUCTS_PAGE_SIZE && (
              <div className="flex justify-end mt-4 mb-2">
                <button
                  onClick={() => {
                    setVisibleCount((count) =>
                      count >= p.related.length
                        ? RELATED_PRODUCTS_PAGE_SIZE
                        : Math.min(count + RELATED_PRODUCTS_PAGE_SIZE, p.related.length)
                    );
                  }}
                  className="text-sm font-medium text-emerald-600 hover:text-emerald-700 hover:underline cursor-pointer transition-all duration-300"
                >
                  {visibleCount >= p.related.length ? "VIEW LESS" : "VIEW MORE"}
                </button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
