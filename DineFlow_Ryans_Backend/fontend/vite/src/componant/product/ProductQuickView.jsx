import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, X } from "lucide-react";
import API from "../../services/api";
import { useAuth } from "../../context/AuthContext";
import ProductImage from "./ProductImage";

const formatPrice = (price) =>
  Number.isFinite(Number(price)) ? `Tk ${Number(price).toLocaleString("en-US")}` : "Price unavailable";

export default function ProductQuickView({ productId, onClose }) {
  const { userInfo } = useAuth();
  const [product, setProduct] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [activeImage, setActiveImage] = useState(0);
  const [cartMessage, setCartMessage] = useState("");

  useEffect(() => {
    let active = true;
    const fetchProduct = async () => {
      try {
        const response = await API.get(`/products/${productId}`);
        if (active) setProduct(response.data?.data);
      } catch (requestError) {
        if (active) {
          setError(requestError.response?.data?.message || requestError.message || "Failed to load product");
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    fetchProduct();
    return () => {
      active = false;
    };
  }, [productId]);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleKeyDown = (event) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [onClose]);

  const images = product?.images?.length
    ? product.images
    : ["/no-image.svg"];
  const specifications = [
    ...(Array.isArray(product?.specifications)
      ? product.specifications
          .filter((item) => item?.label)
          .map((item) => [item.label, item.value])
      : []),
    ...(product?.specs && typeof product.specs === "object"
      ? Object.entries(product.specs)
      : []),
  ].slice(0, 8);

  const addToCart = async () => {
    if (!userInfo?.token) {
      setCartMessage("Please login first");
      return;
    }
    if (product?.inStock === false) return;

    try {
      await API.post("/cart", { product: product._id, qty: 1 });
      setCartMessage("Added to cart");
    } catch (requestError) {
      console.error("Failed to add product to cart:", requestError);
      setCartMessage(
        requestError.response?.data?.message || requestError.message || "Failed to add to cart"
      );
    }
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[100] flex items-start justify-center overflow-y-auto bg-black/55 px-3 py-8 sm:items-center"
      onClick={onClose}
    >
      <section
        role="dialog"
        aria-modal="true"
        aria-label="Product quick view"
        className="relative w-full max-w-4xl rounded bg-white p-5 shadow-2xl sm:p-7"
        onClick={(event) => event.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="absolute right-2 top-2 z-10 rounded-full p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          aria-label="Close quick view"
        >
          <X size={20} />
        </button>

        {loading ? (
          <p className="py-24 text-center text-sm text-slate-500">Loading product...</p>
        ) : error ? (
          <p role="alert" className="py-24 text-center text-sm text-red-600">{error}</p>
        ) : product ? (
          <div className="grid gap-6 md:grid-cols-2">
            <div className="grid grid-cols-[52px_minmax(0,1fr)] gap-3">
              <div className="flex flex-col gap-2">
                {images.slice(0, 6).map((image, index) => (
                  <button
                    key={`${image}-${index}`}
                    type="button"
                    onClick={() => setActiveImage(index)}
                    className={`h-12 w-[52px] rounded border p-1 ${
                      activeImage === index ? "border-emerald-500" : "border-slate-200"
                    }`}
                    aria-label={`View image ${index + 1}`}
                  >
                    <img src={image} alt="" className="h-full w-full object-contain" />
                  </button>
                ))}
              </div>
              <div className="relative flex min-h-64 items-center justify-center">
                <ProductImage
                  src={images[activeImage] || images[0]}
                  alt={product.name}
                  width="100%"
                  height="320px"
                  lazy={false}
                />
                {images.length > 1 && (
                  <>
                    <button
                      type="button"
                      onClick={() => setActiveImage((activeImage - 1 + images.length) % images.length)}
                      className="absolute left-1 rounded-full bg-white/90 p-1 shadow"
                      aria-label="Previous image"
                    >
                      <ChevronLeft size={18} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setActiveImage((activeImage + 1) % images.length)}
                      className="absolute right-1 rounded-full bg-white/90 p-1 shadow"
                      aria-label="Next image"
                    >
                      <ChevronRight size={18} />
                    </button>
                  </>
                )}
              </div>
            </div>

            <div className="space-y-3 pr-4">
              <h2 className="text-lg font-semibold leading-snug text-slate-900">{product.name}</h2>
              {product.brand?.name && <p className="text-sm text-slate-600">Brand: {product.brand.name}</p>}
              {product.ratingAvg > 0 && (
                <p className="text-sm text-emerald-600">
                  {"★".repeat(Math.round(product.ratingAvg))}{" "}
                  <span className="text-slate-500">{product.ratingAvg} rating</span>
                </p>
              )}
              <div className="bg-slate-50 p-3">
                <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Special Price</p>
                <p className="text-xl font-bold text-slate-900">
                  {formatPrice(product.finalPrice ?? product.price)}
                </p>
                {product.discountPercent > 0 && (
                  <p className="text-sm text-emerald-600">Save {product.discountPercent}%</p>
                )}
                {product.finalPrice < product.price && (
                  <p className="text-sm text-slate-500 line-through">{formatPrice(product.price)}</p>
                )}
              </div>
              <button
                type="button"
                onClick={addToCart}
                disabled={product.inStock === false}
                className="rounded bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-400"
              >
                {product.inStock === false ? "Out of Stock" : "Add to Cart"}
              </button>
              {cartMessage && <p role="status" className="text-sm text-slate-600">{cartMessage}</p>}

              <div>
                <h3 className="font-semibold text-slate-800">Quick Overview</h3>
                {specifications.length ? (
                  <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-slate-700">
                    {specifications.map(([label, value]) => (
                      <li key={label}>
                        <span className="font-medium">{label}:</span> {String(value ?? "—")}
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="mt-1 text-sm text-slate-500">No specifications available.</p>
                )}
              </div>
            </div>
          </div>
        ) : null}
      </section>
    </div>,
    document.body
  );
}
