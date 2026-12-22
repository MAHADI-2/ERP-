import "dotenv/config";
import { pathToFileURL } from "node:url";
import mongoose from "mongoose";
import { mkdir, writeFile, stat } from "node:fs/promises";
import path from "node:path";
import Product from "../src/model/Product.js";
import Category from "../src/model/Category.js";
import Brand from "../src/model/Brand.js";

const uploadDirectory = path.resolve(process.env.UPLOAD_DIR || "uploads");
const placeholderDir = path.join(uploadDirectory, "product-placeholders");

/* ────────────────────────────────────────────────────────────
   Category → color + icon map
   ──────────────────────────────────────────────────────────── */
const CATEGORY_CONFIG = {
  laptop: { color: "#3b82f6", icon: "laptop" },
  mobile: { color: "#a855f7", icon: "mobile" },
  tablet: { color: "#fb7185", icon: "tablet" },
  monitor: { color: "#14b8a6", icon: "monitor" },
  tv: { color: "#4f46e5", icon: "tv" },
  desktop: { color: "#2563eb", icon: "desktop" },
  accessories: { color: "#f97316", icon: "accessory" },
  processor: { color: "#6366f1", icon: "chip" },
  motherboard: { color: "#ec4899", icon: "motherboard" },
  "graphics-card": { color: "#ef4444", icon: "gpu" },
  ram: { color: "#06b6d4", icon: "ram" },
  ssd: { color: "#10b981", icon: "storage" },
  "power-supply": { color: "#eab308", icon: "psu" },
  casing: { color: "#64748b", icon: "case" },
  printer: { color: "#8b5cf6", icon: "printer" },
  camera: { color: "#f43f5e", icon: "camera" },
  headphone: { color: "#d946ef", icon: "headphone" },
  speaker: { color: "#84cc16", icon: "speaker" },
  gaming: { color: "#c026d3", icon: "gaming" },
  networking: { color: "#0d9488", icon: "network" },
  ac: { color: "#22c55e", icon: "ac" },
  "smart-watch": { color: "#f59e0b", icon: "watch" },
};

const DEFAULT_CONFIG = { color: "#94a3b8", icon: "product" };

const categoryColor = (slug) => {
  const key = String(slug || "").toLowerCase();
  return CATEGORY_CONFIG[key] || DEFAULT_CONFIG;
};

/* ────────────────────────────────────────────────────────────
   Simple SVG icons (geometric, no external dependencies)
   ──────────────────────────────────────────────────────────── */
const iconSvg = (type, cx, cy, r, color) => {
  const white = "#ffffff";
  switch (type) {
    case "laptop":
      return `
        <rect x="${cx - r * 0.72}" y="${cy - r * 0.55}" width="${r * 1.44}" height="${r * 1.1}" rx="8" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <rect x="${cx - r * 0.62}" y="${cy - r * 0.42}" width="${r * 1.24}" height="${r * 0.32}" rx="4" fill="${white}"/>
      `;
    case "mobile":
      return `
        <rect x="${cx - r * 0.5}" y="${cy - r * 0.75}" width="${r}" height="${r * 1.5}" rx="16" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <rect x="${cx - r * 0.38}" y="${cy - r * 0.68}" width="${r * 0.76}" height="${r * 0.14}" rx="3" fill="${white}"/>
      `;
    case "tablet":
      return `
        <rect x="${cx - r * 0.6}" y="${cy - r * 0.6}" width="${r * 1.2}" height="${r * 1.2}" rx="14" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <rect x="${cx - r * 0.45}" y="${cy - r * 0.45}" width="${r * 0.9}" height="${r * 0.9}" rx="8" fill="${white}"/>
      `;
    case "monitor":
      return `
        <rect x="${cx - r * 0.55}" y="${cy - r * 0.5}" width="${r * 1.1}" height="${r * 0.9}" rx="6" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <rect x="${cx - r * 0.12}" y="${cy + r * 0.38}" width="${r * 0.24}" height="${r * 0.18}" fill="${white}"/>
        <line x1="${cx}" y1="${cy + r * 0.56}" x2="${cx}" y2="${cy + r * 0.72}" stroke="${white}" stroke-width="10" stroke-linecap="round"/>
      `;
    case "tv":
      return `
        <rect x="${cx - r * 0.62}" y="${cy - r * 0.5}" width="${r * 1.24}" height="${r * 1}" rx="4" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <rect x="${cx - r * 0.48}" y="${cy - r * 0.36}" width="${r * 0.96}" height="${r * 0.72}" fill="${white}"/>
        <line x1="${cx - r * 0.3}" y1="${cy + r * 0.48}" x2="${cx + r * 0.3}" y2="${cy + r * 0.48}" stroke="${white}" stroke-width="12" stroke-linecap="round"/>
      `;
    case "desktop":
      return `
        <rect x="${cx - r * 0.5}" y="${cy - r * 0.45}" width="${r}" height="${r * 0.9}" rx="6" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <rect x="${cx - r * 0.38}" y="${cy - r * 0.34}" width="${r * 0.76}" height="${r * 0.68}" fill="${white}"/>
        <rect x="${cx - r * 0.35}" y="${cy + r * 0.42}" width="${r * 0.7}" height="${r * 0.12}" rx="4" fill="${white}"/>
      `;
    case "chip":
      return `
        <rect x="${cx - r * 0.55}" y="${cy - r * 0.55}" width="${r * 1.1}" height="${r * 1.1}" rx="10" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <circle cx="${cx}" cy="${cy}" r="${r * 0.35}" fill="${white}"/>
      `;
    case "motherboard":
      return `
        <rect x="${cx - r * 0.55}" y="${cy - r * 0.55}" width="${r * 1.1}" height="${r * 1.1}" rx="8" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <line x1="${cx - r * 0.4}" y1="${cy}" x2="${cx + r * 0.4}" y2="${cy}" stroke="${white}" stroke-width="10" stroke-linecap="round"/>
        <line x1="${cx}" y1="${cy - r * 0.4}" x2="${cx}" y2="${cy + r * 0.4}" stroke="${white}" stroke-width="10" stroke-linecap="round"/>
      `;
    case "gpu":
      return `
        <rect x="${cx - r * 0.6}" y="${cy - r * 0.35}" width="${r * 1.2}" height="${r * 0.7}" rx="8" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <rect x="${cx - r * 0.45}" y="${cy - r * 0.2}" width="${r * 0.9}" height="${r * 0.4}" rx="4" fill="${white}"/>
      `;
    case "ram":
      return `
        <rect x="${cx - r * 0.55}" y="${cy - r * 0.25}" width="${r * 1.1}" height="${r * 0.5}" rx="8" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <rect x="${cx - r * 0.4}" y="${cy - r * 0.1}" width="${r * 0.8}" height="${r * 0.2}" rx="3" fill="${white}"/>
        <rect x="${cx - r * 0.2}" y="${cy - r * 0.1}" width="${r * 0.4}" height="${r * 0.2}" rx="3" fill="${white}"/>
      `;
    case "storage":
      return `
        <rect x="${cx - r * 0.5}" y="${cy - r * 0.4}" width="${r}" height="${r * 0.8}" rx="6" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <rect x="${cx - r * 0.35}" y="${cy - r * 0.28}" width="${r * 0.7}" height="${r * 0.56}" rx="4" fill="${white}"/>
      `;
    case "psu":
      return `
        <rect x="${cx - r * 0.45}" y="${cy - r * 0.55}" width="${r * 0.9}" height="${r * 1.1}" rx="8" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <circle cx="${cx}" cy="${cy}" r="${r * 0.3}" fill="${white}"/>
      `;
    case "case":
      return `
        <rect x="${cx - r * 0.5}" y="${cy - r * 0.55}" width="${r}" height="${r * 1.1}" rx="6" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <rect x="${cx - r * 0.35}" y="${cy - r * 0.4}" width="${r * 0.7}" height="${r * 0.8}" rx="4" fill="${white}"/>
      `;
    case "printer":
      return `
        <rect x="${cx - r * 0.55}" y="${cy - r * 0.4}" width="${r * 1.1}" height="${r * 0.8}" rx="6" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <rect x="${cx - r * 0.4}" y="${cy + r * 0.05}" width="${r * 0.8}" height="${r * 0.35}" rx="4" fill="${white}"/>
        <line x1="${cx - r * 0.2}" y1="${cy + r * 0.42}" x2="${cx + r * 0.2}" y2="${cy + r * 0.42}" stroke="${white}" stroke-width="10" stroke-linecap="round"/>
      `;
    case "camera":
      return `
        <circle cx="${cx}" cy="${cy}" r="${r * 0.5}" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <circle cx="${cx}" cy="${cy}" r="${r * 0.22}" fill="${white}"/>
      `;
    case "headphone":
      return `
        <path d="M ${cx - r * 0.55} ${cy - r * 0.1} L ${cx - r * 0.55} ${cy - r * 0.5} Q ${cx - r * 0.55} ${cy - r * 0.7} ${cx - r * 0.35} ${cy - r * 0.7} L ${cx + r * 0.35} ${cy - r * 0.7} Q ${cx + r * 0.55} ${cy - r * 0.7} ${cx + r * 0.55} ${cy - r * 0.5} L ${cx + r * 0.55} ${cy - r * 0.1}" fill="none" stroke="${white}" stroke-width="14" stroke-linecap="round" stroke-linejoin="round"/>
        <ellipse cx="${cx - r * 0.45}" cy="${cy - r * 0.6}" rx="${r * 0.25}" ry="${r * 0.18}" fill="none" stroke="${white}" stroke-width="10"/>
        <ellipse cx="${cx + r * 0.45}" cy="${cy - r * 0.6}" rx="${r * 0.25}" ry="${r * 0.18}" fill="none" stroke="${white}" stroke-width="10"/>
      `;
    case "speaker":
      return `
        <circle cx="${cx}" cy="${cy}" r="${r * 0.5}" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <circle cx="${cx}" cy="${cy}" r="${r * 0.2}" fill="${white}"/>
        <circle cx="${cx - r * 0.35}" cy="${cy}" r="${r * 0.08}" fill="${white}"/>
        <circle cx="${cx + r * 0.35}" cy="${cy}" r="${r * 0.08}" fill="${white}"/>
      `;
    case "gaming":
      return `
        <polygon points="${cx},${cy - r * 0.55} ${cx + r * 0.48},${cy - r * 0.18} ${cx + r * 0.18},${cx + r * 0.48 - r * 0.55} ${cx - r * 0.18},${cx + r * 0.48 - r * 0.55} ${cx - r * 0.48},${cy - r * 0.18}" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
      `;
    case "network":
      return `
        <circle cx="${cx}" cy="${cy}" r="${r * 0.4}" fill="none" stroke="${white}" stroke-width="12" stroke-linejoin="round"/>
        <line x1="${cx}" y1="${cy - r * 0.4}" x2="${cx}" y2="${cy - r * 0.55}" stroke="${white}" stroke-width="12" stroke-linecap="round"/>
        <circle cx="${cx - r * 0.3}" cy="${cy + r * 0.1}" r="${r * 0.08}" fill="${white}"/>
        <circle cx="${cx + r * 0.3}" cy="${cy + r * 0.1}" r="${r * 0.08}" fill="${white}"/>
      `;
    case "ac":
      return `
        <rect x="${cx - r * 0.5}" y="${cy - r * 0.35}" width="${r}" height="${r * 0.7}" rx="8" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <line x1="${cx - r * 0.3}" y1="${cy}" x2="${cx + r * 0.3}" y2="${cy}" stroke="${white}" stroke-width="10" stroke-linecap="round"/>
        <line x1="${cx}" y1="${cy - r * 0.25}" x2="${cx}" y2="${cy + r * 0.25}" stroke="${white}" stroke-width="10" stroke-linecap="round"/>
      `;
    case "watch":
      return `
        <rect x="${cx - r * 0.3}" y="${cy - r * 0.4}" width="${r * 0.6}" height="${r * 0.8}" rx="10" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <rect x="${cx - r * 0.22}" y="${cy - r * 0.32}" width="${r * 0.44}" height="${r * 0.64}" rx="6" fill="${white}"/>
        <line x1="${cx - r * 0.45}" y1="${cy - r * 0.4}" x2="${cx - r * 0.55}" y2="${cy - r * 0.5}" stroke="${white}" stroke-width="10" stroke-linecap="round"/>
        <line x1="${cx + r * 0.45}" y1="${cy - r * 0.4}" x2="${cx + r * 0.55}" y2="${cy - r * 0.5}" stroke="${white}" stroke-width="10" stroke-linecap="round"/>
      `;
    default:
      return `
        <rect x="${cx - r * 0.5}" y="${cy - r * 0.5}" width="${r}" height="${r}" rx="12" fill="none" stroke="${white}" stroke-width="14" stroke-linejoin="round"/>
        <circle cx="${cx}" cy="${cy}" r="${r * 0.35}" fill="${white}"/>
      `;
  }
};

/* ────────────────────────────────────────────────────────────
   Build SVG
   ──────────────────────────────────────────────────────────── */
const escapeXml = (value) =>
  String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");

const truncate = (value, maxLength) => {
  const text = String(value || "").trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 1)}…` : text;
};

const buildSvg = (product, categoryName, config) => {
  const brandName = product.brand && typeof product.brand === "object" ? product.brand.name : "";
  const brand = escapeXml(truncate(brandName || "Product", 24));
  const name = escapeXml(truncate(product.name || "Product", 30));
  const catName = escapeXml(truncate(categoryName || "Product", 20));

  const color = config.color;
  const lighter = adjustColor(color, 20);
  const darker = adjustColor(color, -20);

  return `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="${lighter}"/>
      <stop offset="100%" stop-color="${color}"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="8" stdDeviation="12" flood-opacity="0.25"/>
    </filter>
  </defs>
  <rect width="800" height="800" rx="40" fill="url(#bg)"/>
  <rect x="60" y="60" width="680" height="460" rx="28" fill="#ffffff" opacity="0.92" filter="url(#shadow)"/>
  <g transform="translate(400, 290)">
    ${iconSvg(config.icon, 0, 0, 150, color)}
  </g>
  <text x="400" y="600" text-anchor="middle" fill="${darker}" font-family="Arial, Helvetica, sans-serif" font-size="21" font-weight="700" letter-spacing="0.5">${brand}</text>
  <text x="400" y="645" text-anchor="middle" fill="#0f172a" font-family="Arial, Helvetica, sans-serif" font-size="27" font-weight="800">${name}</text>
  <text x="400" y="700" text-anchor="middle" fill="${darker}" font-family="Arial, Helvetica, sans-serif" font-size="16" opacity="0.7">${catName}</text>
</svg>`;
};

/* ────────────────────────────────────────────────────────────
   Color utilities
   ──────────────────────────────────────────────────────────── */
const adjustColor = (hex, amount) => {
  const h = hex.startsWith("#") ? hex.slice(1) : hex;
  const num = parseInt(h, 16);
  const r = Math.min(255, Math.max(0, ((num >> 16) & 0xff) + amount));
  const g = Math.min(255, Math.max(0, ((num >> 8) & 0xff) + amount));
  const b = Math.min(255, Math.max(0, (num & 0xff) + amount));
  return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
};

/* ────────────────────────────────────────────────────────────
   Slug helper (for filenames)
   ──────────────────────────────────────────────────────────── */
const makeSlug = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const run = async () => {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const replaceBroken = args.includes("--replace-broken");

  await mongoose.connect(process.env.MONGO_URL);
  console.log("Connected to database:", mongoose.connection.name);

  const products = await Product.find({}, "name slug brand images category")
    .populate("category", "name slug")
    .populate("brand", "name")
    .lean();

  const hasValidImage = (imgs) => {
    if (!Array.isArray(imgs) || imgs.length === 0) return false;
    return imgs.some((i) => typeof i === "string" && i.trim() && i.startsWith("http") && !i.includes("localhost:"));
  };

  const missingOrBroken = products.filter((p) => {
    if (!replaceBroken) {
      return !hasValidImage(p.images);
    }
    return !hasValidImage(p.images);
  });

  console.log(`Total products: ${products.length}`);
  console.log(`Products needing placeholder: ${missingOrBroken.length}`);
  console.log(`Replace broken mode: ${replaceBroken}`);

  if (dryRun) {
    console.log("Dry run: no files written, no database changes.");
    await mongoose.disconnect();
    return;
  }

  await mkdir(placeholderDir, { recursive: true });
  let written = 0;
  let skipped = 0;

  for (const product of missingOrBroken) {
    const category = product.category || {};
    const config = categoryColor(category.slug);
    const fileName = `${makeSlug(product.slug || product._id)}.svg`;
    const filePath = path.join(placeholderDir, fileName);

    let exists = false;
    try {
      await stat(filePath);
      exists = true;
    } catch { /* file does not exist */ }

    if (exists) {
      skipped++;
      continue;
    }

    const svg = buildSvg(product, category.name, config);
    await writeFile(filePath, svg);
    written++;
  }

  console.log(`Placeholders written: ${written}`);
  console.log(`Already existed (skipped): ${skipped}`);
  console.log(`Placeholder folder: ${placeholderDir}`);
  await mongoose.disconnect();
};

if (pathToFileURL(path.resolve(process.argv[1] || "")).href === import.meta.url) {
  run().catch((error) => {
    console.error("Placeholder generation failed:", error.message);
    process.exitCode = 1;
  }).finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });
}
