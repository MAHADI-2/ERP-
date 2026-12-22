import "dotenv/config";
import { createHash } from "node:crypto";
import { lookup } from "node:dns/promises";
import { mkdir, stat, writeFile } from "node:fs/promises";
import { isIP } from "node:net";
import path from "node:path";
import { pathToFileURL } from "node:url";
import mongoose from "mongoose";
import Product from "../src/model/Product.js";
import Brand from "../src/model/Brand.js";

const SEARCH_URL = "https://google.serper.dev/images";
const MAX_IMAGE_BYTES = 12 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 15_000;
const SEARCH_INTERVAL_MS = 1_000;
const IMAGE_INTERVAL_MS = 350;
const uploadDirectory = path.resolve(process.env.UPLOAD_DIR || "uploads");
let serverBaseUrl = "";

let lastSearchAt = 0;
let lastImageRequestAt = 0;

const waitForInterval = async (lastRequestAt, interval) => {
  const wait = interval - (Date.now() - lastRequestAt);
  if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
};

const normalizedMongoTarget = (value) => {
  const parsed = new URL(value);
  const database = parsed.pathname.replace(/^\/+|\/+$/g, "").toLowerCase();
  return `${parsed.protocol}//${parsed.hostname.toLowerCase()}/${database}`;
};

const databaseUrlFor = (args) => {
  const targetArg = args.find((arg) => arg.startsWith("--target="));
  const target = targetArg ? targetArg.slice("--target=".length) : "test";
  const testUrl = process.env.MONGO_URL_TEST;
  const productionUrl = process.env.MONGO_URL;

  if (!["test", "production"].includes(target)) {
    throw new Error("Use --target=test or --target=production.");
  }
  if (target === "test" && !testUrl) throw new Error("MONGO_URL_TEST is required for test runs.");
  if (target === "production" && !productionUrl) throw new Error("MONGO_URL is required for production runs.");

  if (testUrl && productionUrl) {
    let sameDatabase;
    try {
      sameDatabase = normalizedMongoTarget(testUrl) === normalizedMongoTarget(productionUrl);
    } catch {
      throw new Error("MONGO_URL and MONGO_URL_TEST must be valid MongoDB URLs.");
    }
    if (sameDatabase) {
      throw new Error("Refusing to run: MONGO_URL_TEST points to the same database as MONGO_URL.");
    }
  }

  if (target === "production") {
    if (!args.includes("--confirm-production")) {
      throw new Error("Production requires explicit approval: pass --confirm-production only after approval.");
    }
    return { target, url: productionUrl };
  }

  return { target, url: testUrl };
};

const isPrivateAddress = (address) => {
  const version = isIP(address);
  if (version === 4) {
    const [a, b, c] = address.split(".").map(Number);
    return a === 0 || a === 10 || a === 127 || a >= 224 ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 192 && b === 0 && (c === 0 || c === 2)) ||
      (a === 198 && (b === 18 || b === 19 || b === 51)) ||
      (a === 203 && b === 0 && c === 113);
  }
  if (version === 6) {
    const normalized = address.toLowerCase();
    if (normalized.startsWith("::ffff:")) {
      return isPrivateAddress(normalized.slice("::ffff:".length));
    }
    return normalized === "::" || normalized === "::1" ||
      normalized.startsWith("fc") || normalized.startsWith("fd") ||
      /^fe[89ab]/.test(normalized) || normalized.startsWith("ff") ||
      normalized.startsWith("2001:db8:");
  }
  return true;
};

const assertPublicHttpUrl = async (value) => {
  const url = new URL(value);
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Only HTTP image URLs are supported.");
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (hostname === "localhost" || hostname.endsWith(".localhost") || hostname.endsWith(".local")) {
    throw new Error("Private image hosts are not allowed.");
  }
  const addresses = isIP(hostname)
    ? [{ address: hostname }]
    : await lookup(hostname, { all: true, verbatim: true });
  if (!addresses.length || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new Error("Private image hosts are not allowed.");
  }
  return url;
};

const fetchPublicUrl = async (value, options = {}) => {
  let currentUrl = value;
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    const url = await assertPublicHttpUrl(currentUrl);
    await waitForInterval(lastImageRequestAt, IMAGE_INTERVAL_MS);
    lastImageRequestAt = Date.now();
    const response = await fetch(url, {
      ...options,
      redirect: "manual",
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (![301, 302, 303, 307, 308].includes(response.status)) return response;
    const location = response.headers.get("location");
    await response.body?.cancel();
    if (!location) throw new Error("Image URL redirected without a location.");
    currentUrl = new URL(location, url).href;
  }
  throw new Error("Image URL exceeded the redirect limit.");
};

const imageContentType = (response) =>
  String(response.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();

const existingLocalUploadPath = (value) => {
  const url = new URL(value, `${serverBaseUrl}/`);
  const serverOrigin = new URL(serverBaseUrl).origin;
  if (url.origin !== serverOrigin || !url.pathname.startsWith("/uploads/")) return null;
  const relativePath = decodeURIComponent(url.pathname.slice("/uploads/".length));
  const resolvedPath = path.resolve(uploadDirectory, relativePath);
  if (!resolvedPath.startsWith(`${uploadDirectory}${path.sep}`)) {
    throw new Error("Invalid local upload path.");
  }
  return resolvedPath;
};

const isExistingImageHealthy = async (value, { localOnly = false } = {}) => {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const absoluteUrl = new URL(value, `${serverBaseUrl}/`).href;
    const localPath = existingLocalUploadPath(absoluteUrl);
    if (localPath) {
      const file = await stat(localPath);
      return file.isFile() && file.size > 0;
    }
    if (localOnly) return false;

    const response = await fetchPublicUrl(absoluteUrl, { method: "HEAD", headers: { Accept: "image/*" } });
    const healthy = response.status === 200 && imageContentType(response).startsWith("image/");
    await response.body?.cancel();
    if (healthy || ![403, 405, 501].includes(response.status)) return healthy;

    const fallback = await fetchPublicUrl(absoluteUrl, { method: "GET", headers: { Accept: "image/*" } });
    const fallbackHealthy = fallback.status === 200 && imageContentType(fallback).startsWith("image/");
    await fallback.body?.cancel();
    return fallbackHealthy;
  } catch {
    return false;
  }
};

const searchImageResults = async (query) => {
  const apiKey = process.env.SERPER_API_KEY;
  if (!apiKey) throw new Error("SERPER_API_KEY is missing from .env.");
  await waitForInterval(lastSearchAt, SEARCH_INTERVAL_MS);
  lastSearchAt = Date.now();
  const response = await fetch(SEARCH_URL, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-API-KEY": apiKey,
    },
    body: JSON.stringify({ q: query, num: 10 }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Image search failed with HTTP ${response.status}.`);
  const result = await response.json();
  return Array.isArray(result.images) ? result.images : [];
};

const rankResults = (results, query) => {
  const tokens = query.toLowerCase().split(/[^a-z0-9]+/).filter((token) => token.length > 2);
  return results
    .map((result, index) => {
      const text = `${result.title || ""} ${result.source || ""}`.toLowerCase();
      const score = tokens.reduce((total, token) => total + (text.includes(token) ? 1 : 0), 0);
      return { result, index, score };
    })
    .sort((left, right) => right.score - left.score || left.index - right.index)
    .map(({ result }) => result);
};

const imageExtension = (contentType) => ({
  "image/avif": ".avif",
  "image/gif": ".gif",
  "image/jpeg": ".jpg",
  "image/png": ".png",
  "image/webp": ".webp",
})[contentType];

const isAllowedSource = (value) => {
  const allowedDomainsEnv = process.env.IMAGE_ALLOWED_DOMAINS ?? "";
  const allowedDomains = String(allowedDomainsEnv)
    .split(",")
    .map((domain) => domain.trim().toLowerCase())
    .filter(Boolean);
  if (!value || !allowedDomains.length) return false;
  try {
    const hostname = new URL(value).hostname.toLowerCase();
    return allowedDomains.some((domain) => hostname === domain || hostname.endsWith(`.${domain ?? ""}`));
  } catch {
    return false;
  }
};

const downloadImage = async (imageUrl) => {
  const response = await fetchPublicUrl(imageUrl, { headers: { Accept: "image/*" } });
  const contentType = imageContentType(response);
  const extension = imageExtension(contentType);
  const contentLength = Number(response.headers.get("content-length")) || 0;
  if (response.status !== 200 || !contentType.startsWith("image/") || !extension) {
    await response.body?.cancel();
    throw new Error("Image result did not return HTTP 200 with a supported image content-type.");
  }
  if (contentLength > MAX_IMAGE_BYTES) {
    await response.body?.cancel();
    throw new Error("Image result exceeds the 12 MB limit.");
  }
  const chunks = [];
  let downloadedBytes = 0;
  for await (const chunk of response.body) {
    const bytes = Buffer.from(chunk);
    downloadedBytes += bytes.length;
    if (downloadedBytes > MAX_IMAGE_BYTES) {
      throw new Error("Image result exceeds the 12 MB limit.");
    }
    chunks.push(bytes);
  }
  const buffer = Buffer.concat(chunks);
  if (!buffer.length) {
    throw new Error("Image result is empty or exceeds the 12 MB limit.");
  }
  return { buffer, contentType, extension };
};

const storageConfiguration = () => {
  const cloudinaryUrl = process.env.CLOUDINARY_URL ?? "";
  const values = [
    process.env.CLOUDINARY_CLOUD_NAME ?? "",
    process.env.CLOUDINARY_API_KEY ?? "",
    process.env.CLOUDINARY_API_SECRET ?? "",
  ];
  if (cloudinaryUrl.trim()) {
    return "cloudinary-url";
  }
  const hasSome = values.some(Boolean);
  const hasAll = values.every(Boolean);
  if (hasSome && !hasAll) {
    throw new Error("Cloudinary configuration is incomplete; set all three Cloudinary variables or use local uploads.");
  }
  return hasAll ? "cloudinary" : "local";
};

const storeImage = async (productId, image, target, forceLocal = false) => {
  const digest = createHash("sha256").update(image.buffer).digest("hex");
  const publicId = `${productId}-${digest}`;
  const storage = storageConfiguration();
  if (!forceLocal && storage === "cloudinary-url") {
    const { v2: cloudinary } = await import("cloudinary");
    cloudinary.config(process.env.CLOUDINARY_URL);
    const result = await new Promise((resolve, reject) => {
      cloudinary.uploader.upload_stream(
        { folder: "dineflow/products", public_id: publicId, overwrite: true, resource_type: "image" },
        (error, uploaded) => error ? reject(error) : resolve(uploaded),
      ).end(image.buffer);
    });
    return result.secure_url;
  }
  if (!forceLocal && storage === "cloudinary") {
    const { v2: cloudinary } = await import("cloudinary");
    cloudinary.config({
      cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
      api_key: process.env.CLOUDINARY_API_KEY,
      api_secret: process.env.CLOUDINARY_API_SECRET,
    });
    const result = await new Promise((resolve, reject) => {
      cloudinary.uploader.upload_stream(
        { folder: "dineflow/products", public_id: publicId, overwrite: true, resource_type: "image" },
        (error, uploaded) => error ? reject(error) : resolve(uploaded),
      ).end(image.buffer);
    });
    return result.secure_url;
  }

  if (target === "production" && !process.env.SERVER_URL) {
    throw new Error("SERVER_URL is required when storing images in local uploads in production.");
  }
  const fileName = `${publicId}${image.extension}`;
  const filePath = path.join(uploadDirectory, "products", fileName);
  await mkdir(path.dirname(filePath), { recursive: true });
  await writeFile(filePath, image.buffer);
  return `${serverBaseUrl}/uploads/products/${fileName}`;
};

const productName = (product) => product?.name || `product ${product?._id || "unknown"}`;

const xmlText = (value) => String(value || "")
  .replace(/&/g, "&amp;")
  .replace(/</g, "&lt;")
  .replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;")
  .replace(/'/g, "&apos;");

const shortText = (value, maxLength) => {
  const text = String(value || "").trim();
  return text.length > maxLength ? `${text.slice(0, maxLength - 3)}...` : text;
};

const makeSlug = (value) =>
  String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const createPlaceholderImage = (product) => {
  const brandName = typeof product.brand === "object" ? product.brand?.name : "";
  const brand = xmlText(shortText(brandName || "Product", 28));
  const name = xmlText(shortText(product.name || "Image unavailable", 38));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 1000 1000">
  <defs>
    <linearGradient id="background" x2="1" y2="1">
      <stop stop-color="#f8fafc"/>
      <stop offset="1" stop-color="#e2e8f0"/>
    </linearGradient>
    <linearGradient id="box" x2="1" y2="1">
      <stop stop-color="#dbeafe"/>
      <stop offset="1" stop-color="#c7d2fe"/>
    </linearGradient>
  </defs>
  <rect width="1000" height="1000" rx="48" fill="url(#background)"/>
  <circle cx="500" cy="370" r="220" fill="#ffffff" opacity=".8"/>
  <g fill="none" stroke="#64748b" stroke-linecap="round" stroke-linejoin="round" stroke-width="24">
    <path d="m500 190 190 105v220L500 620 310 515V295z" fill="url(#box)"/>
    <path d="m310 295 190 110 190-110M500 405v215"/>
  </g>
  <text x="500" y="730" text-anchor="middle" fill="#334155" font-family="Arial, Helvetica, sans-serif" font-size="26" font-weight="700" letter-spacing="5">${brand}</text>
  <text x="500" y="790" text-anchor="middle" fill="#0f172a" font-family="Arial, Helvetica, sans-serif" font-size="32" font-weight="700">${name}</text>
  <text x="500" y="850" text-anchor="middle" fill="#64748b" font-family="Arial, Helvetica, sans-serif" font-size="20">PRODUCT IMAGE COMING SOON</text>
</svg>`;
  return { buffer: Buffer.from(svg), contentType: "image/svg+xml", extension: ".svg" };
};

const isPlaceholderUrl = (value) => {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const url = new URL(value);
    return String(url.pathname ?? "").includes("/product-placeholders/") || String(url.hostname ?? "").includes("localhost");
  } catch {
    return false;
  }
};

const fillProductImages = async (product, target, placeholders, replaceBroken) => {
  const currentImages = Array.isArray(product.images)
    ? product.images.filter((image) => typeof image === "string" && image.trim())
    : [];
  const checkedImages = [];
  for (const image of currentImages) {
    const isLocalhost = typeof image === "string" && image.includes("localhost:");
    const isPlaceholder = isPlaceholderUrl(image);
    if (replaceBroken && (isLocalhost || isPlaceholder)) {
      checkedImages.push({ image, healthy: false, reason: isPlaceholder ? "placeholder" : "localhost-url" });
    } else {
      checkedImages.push({ image, healthy: await isExistingImageHealthy(image, { localOnly: placeholders }) });
    }
  }
  const healthyImages = [...new Set(checkedImages.filter((item) => item.healthy).map((item) => item.image))];
  if (healthyImages.length === currentImages.length && currentImages.length > 0) {
    return { skipped: true, reason: "all existing images are healthy" };
  }

  let image;
  if (placeholders) {
    const fileName = `${makeSlug(product.slug || product._id)}.svg`;
    image = { buffer: null, contentType: "image/svg+xml", extension: ".svg", url: `${serverBaseUrl}/uploads/product-placeholders/${fileName}` };
  } else {
    const brandName = typeof product.brand === "object" ? product.brand?.name : "";
    const query = [brandName, product.name].filter(Boolean).join(" ").trim();
    if (!query) throw new Error("Product has no searchable name.");

    const results = rankResults(await searchImageResults(query), query);
    let lastRejection = "";
    for (const result of results) {
      const imageUrl = result.imageUrl;
      const sourceLink = result.link || "";
      if (typeof imageUrl !== "string" || !imageUrl) {
        lastRejection = "no imageUrl in result";
        continue;
      }
      if (!isAllowedSource(imageUrl)) {
        lastRejection = `domain not allowlisted: ${new URL(imageUrl).hostname}`;
        continue;
      }
      try {
        image = await downloadImage(imageUrl);
        const sourceDomain = new URL(imageUrl).hostname;
        console.log(`    ↳ source domain: ${sourceDomain}`);
        break;
      } catch (error) {
        lastRejection = `download failed: ${error.message}`;
        continue;
      }
    }
    if (!image) throw new Error(`No search result passed checks. Last rejection: ${lastRejection}`);
  }

  let storedUrl;
  if (image.url) {
    storedUrl = image.url;
  } else {
    storedUrl = await storeImage(product._id, image, target, placeholders);
  }
  const images = [...new Set([...healthyImages, storedUrl])];
  const update = await Product.updateOne(
    { _id: product._id, __v: product.__v },
    { $set: { images }, $inc: { __v: 1 } },
  );
  if (update.matchedCount !== 1) {
    throw new Error("Product changed while its image was being filled; rerun the script.");
  }

  return { skipped: false, imageUrl: storedUrl, sourceDomain: image && image.url ? new URL(image.url).hostname : "" };
};

const run = async () => {
  const args = Array.isArray(process.argv) ? process.argv.slice(2) : [];
  const { target, url } = databaseUrlFor(args);
  const dryRun = Array.isArray(args) && (!args.includes("--run") && !args.includes("--apply") || args.includes("--dry-run"));
  const placeholders = Array.isArray(args) && args.includes("--placeholders");
  const replaceBroken = Array.isArray(args) && args.includes("--replace-broken");
  const limitArg = Array.isArray(args) ? args.find((arg) => arg.startsWith("--limit=")) : null;
  const limit = limitArg ? parseInt(limitArg.slice("--limit=".length), 10) : null;
  if (limit !== null && (isNaN(limit) || limit < 1)) {
    throw new Error("--limit must be a positive integer (e.g. --limit=5).");
  }
  // Dry-run always uses MONGO_URL (no writes, safe to point at production database)
  const mongoUrl = dryRun ? process.env.MONGO_URL : url;
  const configuredServerUrl = target === "production" ? process.env.SERVER_URL : process.env.SERVER_URL_TEST;
  serverBaseUrl = new URL(
    configuredServerUrl || `http://localhost:${process.env.PORT || 4000}`,
  ).origin;
  const serverBaseUrlStr = typeof serverBaseUrl === "string" ? serverBaseUrl : "";
  if (target === "production" && !dryRun && typeof serverBaseUrlStr.includes === "function" && serverBaseUrlStr.includes("localhost")) {
    throw new Error("SERVER_URL is set to localhost in production. Set SERVER_URL to your Render backend URL before running.");
  }
  if (!dryRun && !placeholders && !process.env.SERPER_API_KEY) {
    throw new Error("SERPER_API_KEY is missing from .env.");
  }
  if (!dryRun && !placeholders && !String(process.env.IMAGE_ALLOWED_DOMAINS || "").trim()) {
    throw new Error("IMAGE_ALLOWED_DOMAINS must list sources authorized for image reuse.");
  }
  await mongoose.connect(mongoUrl);

  const products = await Product.find({})
    .select("name brand images __v")
    .populate("brand", "name")
    .lean();
  if (dryRun) {
    let missingOrBroken = 0;
    for (const product of products) {
      const imgs = Array.isArray(product.images) ? product.images : [];
      const hasValidImage = imgs.some((i) => {
        if (typeof i !== "string" || !i.trim()) return false;
        if (!i.startsWith("http")) return false;
        if (isPlaceholderUrl(i)) return false;
        return true;
      });
      if (!hasValidImage) missingOrBroken++;
    }
    console.log(`Dry run (${target} database): ${products.length} products scanned; ${missingOrBroken} need image (replaceBroken=${replaceBroken}).`);
    console.log("No search API calls, downloads, uploads, or database writes were made.");
    return;
  }

  // Apply limit if specified
  const productsToProcess = limit ? products.slice(0, limit) : products;

  const report = { filled: [], skipped: [], failed: [] };
  for (const product of productsToProcess) {
    try {
      const result = await fillProductImages(product, target, placeholders, replaceBroken);
      const item = { name: productName(product), reason: result.reason };
      if (result.skipped) report.skipped.push(item);
      else report.filled.push({ name: item.name, url: result.imageUrl, sourceDomain: result.sourceDomain });
    } catch (error) {
      report.failed.push({ name: productName(product), reason: error.message });
    }
  }

  console.log(`Image fill report (${target} database${placeholders ? ", local placeholders" : ""}${limit ? `, limit=${limit}` : ""})`);
  console.log(`Filled: ${report.filled.length}`);
  console.log(`Skipped: ${report.skipped.length}`);
  console.log(`Failed: ${report.failed.length}`);
  for (const item of report.filled) console.log(`FILLED: ${item.name} (source: ${item.sourceDomain || "placeholder"})`);
  for (const item of report.skipped) console.log(`SKIPPED: ${item.name} (${item.reason})`);
  for (const item of report.failed) console.log(`FAILED: ${item.name} — ${item.reason}`);
  if (report.failed.length) process.exitCode = 1;
};

const invokedPath = process.argv[1] ? pathToFileURL(path.resolve(process.argv[1])).href : "";
if (invokedPath === import.meta.url) {
  run()
    .catch((error) => {
      const message = String(error?.message || error).replace(/mongodb(?:\+srv)?:\/\/[^@\s]+@/gi, "mongodb://[redacted]@");
      console.error(`Image fill could not start: ${message}`);
      console.error(error?.stack);
      process.exitCode = 1;
    })
    .finally(async () => {
      if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
    });
}
