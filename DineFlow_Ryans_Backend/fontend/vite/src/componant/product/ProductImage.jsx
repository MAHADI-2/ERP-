import { useState, useCallback } from "react";

/* ────────────────────────────────────────────────────────────
   Category → color map (matches backend placeholder generator)
   ──────────────────────────────────────────────────────────── */
const CATEGORY_COLORS = {
  laptop: "#3b82f6",
  mobile: "#a855f7",
  tablet: "#fb7185",
  monitor: "#14b8a6",
  tv: "#4f46e5",
  desktop: "#2563eb",
  accessories: "#f97316",
  processor: "#6366f1",
  motherboard: "#ec4899",
  "graphics-card": "#ef4444",
  ram: "#06b6d4",
  ssd: "#10b981",
  "power-supply": "#eab308",
  casing: "#64748b",
  printer: "#8b5cf6",
  camera: "#f43f5e",
  headphone: "#d946ef",
  speaker: "#84cc16",
  gaming: "#c026d3",
  networking: "#0d9488",
  ac: "#22c55e",
  "smart-watch": "#f59e0b",
};

const categoryColor = (slug) => {
  const key = String(slug || "").toLowerCase();
  return CATEGORY_COLORS[key] || "#94a3b8";
};

/* ────────────────────────────────────────────────────────────
   ProductImage - shared image component with fallback
   ──────────────────────────────────────────────────────────── */
export default function ProductImage({
  src,
  alt = "Product",
  categorySlug,
  categoryName,
  className = "",
  aspect = "4/5",
  width,
  height,
  lazy = true,
}) {
  const [error, setError] = useState(false);
  const color = categorySlug ? categoryColor(categorySlug) : "#94a3b8";
  const displayName = categoryName || alt || "Product";
  const brand = alt ? alt.split(" ").slice(0, 2).join(" ") : "Product";

  const handleError = useCallback(() => setError(true), []);

  const fallbackSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
      <defs>
        <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="${adjustColor(color, 20)}"/>
          <stop offset="100%" stop-color="${color}"/>
        </linearGradient>
      </defs>
      <rect width="800" height="800" rx="40" fill="url(#bg)"/>
      <rect x="60" y="60" width="680" height="460" rx="28" fill="#ffffff" opacity="0.92"/>
      <rect x="${400 - 108}" y="${290 - 82.5}" width="216" height="165" rx="8" fill="none" stroke="${color}" stroke-width="14" stroke-linejoin="round"/>
      <rect x="${400 - 93}" y="${290 - 63}" width="186" height="48" rx="4" fill="${color}"/>
      <text x="400" y="600" text-anchor="middle" fill="${adjustColor(color, -20)}" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="700">${escapeXml(brand)}</text>
      <text x="400" y="645" text-anchor="middle" fill="#0f172a" font-family="Arial, Helvetica, sans-serif" font-size="27" font-weight="800">${escapeXml(truncate(displayName, 30))}</text>
      <text x="400" y="700" text-anchor="middle" fill="${adjustColor(color, -20)}" font-family="Arial, Helvetica, sans-serif" font-size="16" opacity="0.7">${escapeXml(truncate(categoryName || "Product", 20))}</text>
    </svg>
  `;

  const imgStyle = {
    width: width || "100%",
    height: height || "100%",
    objectFit: "contain",
    display: "block",
  };

  const wrapperStyle = {
    width: width || "100%",
    height: height || "100%",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    background: "#f8fafc",
    borderRadius: "0.75rem",
    overflow: "hidden",
  };

  const aspectRatios = { "4/5": "aspect-[4/5]", "1/1": "aspect-[1/1]", "3/4": "aspect-[3/4]", "16/9": "aspect-[16/9]" };

  return (
    <div
      className={`relative overflow-hidden rounded-lg ${aspectRatios[aspect] || "aspect-[4/5]"} ${className}`}
      style={wrapperStyle}
    >
      {!error && (
        <img
          src={src}
          alt={alt}
          className="w-full h-full transition-transform duration-300 ease-out group-hover:scale-110"
          style={imgStyle}
          loading={lazy ? "lazy" : "eager"}
          onError={handleError}
        />
      )}
      {error && (
        <div className="w-full h-full flex items-center justify-center">
          <img
            src={`data:image/svg+xml;charset=utf-8,${encodeURIComponent(fallbackSvg)}`}
            alt={`${alt} (placeholder)`}
            className="w-full h-full"
            style={imgStyle}
          />
        </div>
      )}
    </div>
  );
};

const truncate = (value, maxLength) => {
  const text = String(value || "").trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
};

const escapeXml = (value) =>
  String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const adjustColor = (hex, amount) => {
  const h = hex.startsWith("#") ? hex.slice(1) : hex;
  const num = parseInt(h, 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + amount));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + amount));
  const b = Math.min(255, Math.max(0, (num & 0xff) + amount));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
};
