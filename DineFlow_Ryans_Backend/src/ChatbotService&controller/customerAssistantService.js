import Order from "../model/Order.js";
import Product from "../model/Product.js";
import Brand from "../model/Brand.js";
import Category from "../model/Category.js";
import Shipment from "../model/Shipment.js";
import AppError from "../utils/AppError.js";
import { withCatalogDescendants } from "../utils/categoryTree.js";
import { effectivePrice } from "../utils/pricing.js";

const STOP_WORDS = new Set([
  "a", "an", "and", "any", "are", "best", "buy", "can", "could", "cost", "do", "does", "for", "good", "have", "i", "in", "is", "it",
  "looking", "find", "available", "price",
  "me", "my", "need", "of", "please", "product", "recommend", "recommendation", "show",
  "suggest", "the", "this", "to", "under", "want", "what", "which", "with", "within", "you",
  "below", "budget", "taka", "tk", "thousand", "lakh",
  "daam", "dam", "koto", "koy",
  "same", "one", "more", "another", "cheaper", "আরও", "একই", "কম", "বেশি", "এটা", "ওটা",
  "amar", "apnar", "bhalo", "chai", "dorkar", "ekta", "er", "jonno", "ki", "kinbo",
  "kinte", "koto", "khuji", "ta", "theke",
  "আমার", "একটা", "একটি", "কোন", "কোনটা", "কী", "কি", "চাই", "জন্য", "দাম", "দেখান", "কত",
  "দেখাও", "দরকার", "ভালো", "হবে", "হয়", "হয়", "পণ্য", "প্রোডাক্ট", "সাজেস্ট",
]);

const PRODUCT_TYPES = [
  "laptop", "notebook", "ল্যাপটপ", "phone", "mobile", "smartphone", "ফোন", "মোবাইল",
  "tablet", "ট্যাব", "camera", "ক্যামেরা", "headphone", "earphone", "হেডফোন",
  "tv", "television", "টিভি", "monitor", "মনিটর", "router", "রাউটার", "printer",
  "প্রিন্টার", "desktop", "computer", "কম্পিউটার", "pc", "পিসি", "ssd", "ram", "gpu", "keyboard",
  "mouse", "speaker", "স্পিকার", "power bank", "পাওয়ার ব্যাংক", "memory", "মেমোরি",
  "র্যাম", "রাম",
  "air conditioner", "এসি", "fridge", "refrigerator", "ফ্রিজ", "washing machine", "ওয়াশিং মেশিন",
];
const PRODUCT_DETAIL_TERMS = new Set([
  "details", "feature", "features", "spec", "specification", "specifications",
  "warranty", "বৈশিষ্ট্য", "ফিচার", "ওয়ারেন্টি", "ওয়ারেন্টি",
]);
const USE_CASE_TERMS = new Set([
  "gaming", "game", "study", "university", "office", "work", "editing", "design",
  "stream", "photography", "travel", "home", "গেমিং", "গেম", "পড়াশোনা", "পড়াশোনা",
  "অফিস", "কাজ", "ভিডিও", "এডিট", "ডিজাইন",
]);

const ORDER_STATUS_LABELS = {
  pending: "অর্ডারটি গ্রহণের অপেক্ষায়",
  confirmed: "অর্ডার নিশ্চিত হয়েছে",
  processing: "অর্ডার প্রস্তুত করা হচ্ছে",
  picking: "গুদাম থেকে পণ্য তোলা হচ্ছে",
  packed: "পণ্য প্যাক করা হয়েছে",
  "ready-for-dispatch": "কুরিয়ারে দেওয়ার জন্য প্রস্তুত",
  shipped: "কুরিয়ারে পাঠানো হয়েছে",
  "out-for-delivery": "ডেলিভারির জন্য বের হয়েছে",
  delivered: "ডেলিভারি সম্পন্ন হয়েছে",
  "failed-delivery": "ডেলিভারি সম্পন্ন হয়নি; সহায়তা প্রয়োজন",
  cancelled: "অর্ডার বাতিল হয়েছে",
  returned: "পণ্য ফেরত হয়েছে",
  refunded: "টাকা ফেরত দেওয়া হয়েছে",
};

const SHIPMENT_STATUS_LABELS = {
  booked: "কুরিয়ার বুক করা হয়েছে",
  "picked-up": "কুরিয়ার পণ্য সংগ্রহ করেছে",
  "in-transit": "কুরিয়ারে পথে আছে",
  "out-for-delivery": "ডেলিভারির জন্য বের হয়েছে",
  delivered: "ডেলিভারি সম্পন্ন হয়েছে",
  "failed-delivery": "ডেলিভারি সম্পন্ন হয়নি",
  cancelled: "শিপমেন্ট বাতিল হয়েছে",
  returned: "শিপমেন্ট ফেরত হয়েছে",
};

const normalizeBanglaDigits = (value) => value.replace(/[০-৯]/g, (digit) => (
  String("০১২৩৪৫৬৭৮৯".indexOf(digit))
));

const isTrackingRequest = (value) => (
  /(track|tracking|order status|delivery status|where is my order|where.*order|shipment|my order|amar order|order kothay|order ta|amar parcel|delivery kothay|koto dur|kothay ache|\beta\b|distance|how far|when.*arrive|kobe.*(ashbe|pabo)|delivery kobe|অর্ডার|ট্র্যাক|ডেলিভারি|কোথায়|কোথায়|কত দূর|কতদূর|প্রসেস)/i.test(value)
);

const parseBudget = (value) => {
  const text = normalizeBanglaDigits(value).toLowerCase().replace(/,/g, "");
  const patterns = [
    /(?:under|within|below|max(?:imum)?|budget|বাজেট|সর্বোচ্চ|এর মধ্যে|মধ্যে)\D{0,12}(\d+(?:\.\d+)?)\s*(k|thousand|হাজার|lakh|lac|লাখ)?/i,
    /(?:tk|taka|টাকা|৳)\s*(\d+(?:\.\d+)?)\s*(k|thousand|হাজার|lakh|lac|লাখ)?/i,
    /(\d+(?:\.\d+)?)\s*(k|thousand|হাজার|lakh|lac|লাখ|tk|taka|টাকা)/i,
  ];
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (!match) continue;
    const amount = Number(match[1]);
    if (!Number.isFinite(amount) || amount <= 0) continue;
    const unit = String(match[2] || "").toLowerCase();
    const multiplier = /^(lakh|lac|লাখ)$/.test(unit) ? 100000 : /^(k|thousand|হাজার)$/.test(unit) ? 1000 : 1;
    return Math.round(amount * multiplier);
  }
  return null;
};

const extractTerms = (value) => [...new Set(
  (value.toLowerCase().normalize("NFKC").replace(/\u200d/g, "").match(/[\p{L}\p{N}]+/gu) || [])
    .filter((term) => term.length > 1 && term.length <= 32 && !STOP_WORDS.has(term))
)];

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const normalizeCatalogTerm = (term) => {
  if (["র্যাম", "রাম"].includes(term)) return "ram";
  if (["জিবি", "গিগাবাইট"].includes(term)) return "gb";
  if (["ল্যাপটপ", "লাপটপ", "নোটবুক"].includes(term)) return "laptop";
  if (["মোবাইল", "স্মার্টফোন", "ফোন"].includes(term)) return "mobile";
  if (["মনিটর", "ডিসপ্লে"].includes(term)) return "monitor";
  return term;
};
const matchesAnyTerm = (value, terms) => {
  const text = String(value || "").toLowerCase().normalize("NFKC").replace(/\u200d/g, "");
  return terms.some((term) => text.includes(term));
};
const mapSearchExpression = (field, terms) => ({
  $expr: {
    $anyElementTrue: [{
      $map: {
        input: { $objectToArray: { $ifNull: [`$${field}`, {}] } },
        as: "entry",
        in: {
          $or: terms.flatMap((term) => [
            {
              $regexMatch: {
                input: { $convert: { input: "$$entry.k", to: "string", onError: "", onNull: "" } },
                regex: escapeRegex(term),
                options: "i",
              },
            },
            {
              $regexMatch: {
                input: { $convert: { input: "$$entry.v", to: "string", onError: "", onNull: "" } },
                regex: escapeRegex(term),
                options: "i",
              },
            },
          ]),
        },
      },
    }],
  },
});

const canViewOrders = (actor) => (
  Boolean(actor?._id) && !(typeof actor.isEmployee === "function" && actor.isEmployee())
);

const formatOrderStatus = (status) => ORDER_STATUS_LABELS[status] || "অর্ডারের অবস্থা আপডেট হচ্ছে";
const formatShipmentStatus = (status) => SHIPMENT_STATUS_LABELS[status] || "কুরিয়ারের আপডেট অপেক্ষায়";

const trackCustomerOrders = async (text, actor) => {
  if (!canViewOrders(actor)) {
    return {
      answer: "আপনার অর্ডারের অবস্থা নিরাপদে দেখতে আগে customer account-এ sign in করুন। তারপর এখানেই অর্ডার নম্বর দিয়ে জানতে পারবেন।",
      facts: { intent: "order-tracking", authenticated: false },
      actions: [{ label: "Sign in", to: "/login" }],
    };
  }

  const referenceMatch = text.match(/\b(?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{4,}\b/i);
  let orders;
  if (referenceMatch) {
    const reference = referenceMatch[0].toUpperCase();
    let order = await Order.findOne({ user: actor._id, orderNumber: reference })
      .select("orderNumber orderStatus createdAt");
    if (!order) {
      const shipment = await Shipment.findOne({
        $or: [{ trackingNumber: reference }, { shipmentNumber: reference }],
      }).select("order");
      if (shipment) {
        order = await Order.findOne({ _id: shipment.order, user: actor._id })
          .select("orderNumber orderStatus createdAt");
      }
    }
    orders = order ? [order] : [];
  } else {
    orders = await Order.find({ user: actor._id })
      .sort({ createdAt: -1 })
      .limit(3)
      .select("orderNumber orderStatus createdAt");
  }

  if (!orders.length) {
    return {
      answer: referenceMatch
        ? "এই customer account-এ ওই অর্ডার নম্বরটি খুঁজে পাইনি। অর্ডার নম্বরটি মিলিয়ে দেখুন, অথবা আপনার অর্ডার তালিকা খুলুন।"
        : "আপনার account-এ এখনো কোনো অর্ডার খুঁজে পাইনি। অর্ডার করার পর এখানে তার অবস্থা দেখতে পারবেন।",
      facts: { intent: "order-tracking", orders: [] },
      actions: [{ label: "আমার অর্ডার", to: "/orders" }],
    };
  }

  const shipments = await Shipment.find({ order: { $in: orders.map((order) => order._id) } })
    .sort({ createdAt: -1 })
    .select("order shipmentNumber trackingNumber status deliveryAttempts");
  const shipmentByOrder = new Map();
  for (const shipment of shipments) {
    const key = String(shipment.order);
    if (!shipmentByOrder.has(key)) shipmentByOrder.set(key, shipment);
  }

  const trackedOrders = orders.map((order) => {
    const shipment = shipmentByOrder.get(String(order._id));
    const latestAttempt = shipment?.deliveryAttempts?.slice().sort(
      (a, b) => new Date(b.attemptedAt || 0) - new Date(a.attemptedAt || 0)
    )[0];
    return {
      orderNumber: order.orderNumber,
      orderStatus: order.orderStatus,
      orderStatusLabel: formatOrderStatus(order.orderStatus),
      shipmentNumber: shipment?.shipmentNumber || "",
      trackingNumber: shipment?.trackingNumber || "",
      shipmentStatus: shipment?.status || "",
      shipmentStatusLabel: shipment ? formatShipmentStatus(shipment.status) : "",
      lastRecordedLocation: latestAttempt?.location || "",
      liveLocationAvailable: false,
    };
  });

  return {
    answer: `${trackedOrders.map((order) => {
      const shipmentInfo = order.shipmentNumber
        ? ` ${order.shipmentStatusLabel}${order.trackingNumber ? ` · tracking: ${order.trackingNumber}` : ` · shipment: ${order.shipmentNumber}`}${order.lastRecordedLocation ? ` · সর্বশেষ recorded location: ${order.lastRecordedLocation}` : ""}.`
        : " শিপমেন্ট tracking এখনো তৈরি হয়নি।";
      return `অর্ডার ${order.orderNumber}: ${order.orderStatusLabel}.${shipmentInfo}`;
    }).join("\n")}\n\nএই মুহূর্তে courier live GPS/ETA সংযুক্ত নেই, তাই সঠিক দূরত্ব বা live অবস্থান দেখাতে পারি না। এখানে শুধু ERP-তে সর্বশেষ recorded status দেখানো হচ্ছে।`,
    facts: { intent: "order-tracking", orders: trackedOrders, liveLocationAvailable: false },
    actions: [{ label: "আমার অর্ডার", to: "/orders" }],
  };
};

const recommendProducts = async (text) => {
  const terms = extractTerms(text).map(normalizeCatalogTerm);
  const normalizedText = text.toLowerCase().normalize("NFKC").replace(/\u200d/g, "");
  const productTypeMentioned = PRODUCT_TYPES.some((type) => normalizedText.includes(type));
  const banglaProductTypeMentioned = /ল্যাপটপ|লাপটপ|মোবাইল|ফোন|মনিটর|টিভি|ক্যামেরা|প্রিন্টার|পিসি|কম্পিউটার/u.test(text);
  const useCaseMentioned = /(gaming|game|study|university|office|work|editing|design|stream|gaming|গেমিং|গেম|পড়াশোনা|পড়াশোনা|অফিস|কাজ|ভিডিও এডিট|ডিজাইন)/i.test(text);
  const brandMentioned = /(asus|acer|apple|dell|hp|lenovo|msi|samsung|xiaomi|huawei|toshiba|এএসউএস|ডেল|এপল|লেনোভো|এসাস|সামসাং|শাওমি)/i.test(text);
  const asksForPrice = /(price|cost|dam|daam|দাম|মূল্য|কত টাকা|price koto|dam koto)/i.test(text);
  const asksForDetails = asksForPrice || /(spec|specification|feature|warranty|details|কেমন|বৈশিষ্ট্য|ফিচার|ওয়ারেন্টি|ওয়ারেন্টি)/i.test(text);
  const mentionsProductName = terms.some((term) => !PRODUCT_DETAIL_TERMS.has(term) && !USE_CASE_TERMS.has(term));

  if (!productTypeMentioned && !banglaProductTypeMentioned && !mentionsProductName) {
    return {
      answer: "আপনার জন্য ঠিক পণ্যটি সাজেস্ট করতে বলুন: কী ধরনের পণ্য খুঁজছেন, কী কাজে ব্যবহার করবেন (যেমন পড়াশোনা, অফিস, gaming বা editing), আর সর্বোচ্চ বাজেট কত?",
      facts: { intent: "product-discovery", needsClarification: true },
      products: [],
    };
  }

  const searchableTerms = terms.filter((term) => (
    !PRODUCT_DETAIL_TERMS.has(term) && !["budget", "বাজেট", "টাকা", "taka", "tk"].includes(term)
  )).slice(0, 12);
  const fieldMatches = searchableTerms.map((term) => {
    const regex = new RegExp(escapeRegex(term), "i");
    return {
      $or: [
        { name: regex },
        { sku: regex },
        { barcode: regex },
        { productCode: regex },
        { tags: regex },
        { shortDescription: regex },
        { description: regex },
        { "variants.name": regex },
        { "variants.sku": regex },
        { "variants.barcode": regex },
        { "specifications.label": regex },
        { "specifications.value": regex },
      ],
    };
  });
  const catalogRegex = new RegExp(searchableTerms.map(escapeRegex).join("|"), "i");
  const [brands, categories] = await Promise.all([
    Brand.find({ isActive: true, $or: [{ name: catalogRegex }, { slug: catalogRegex }] }).select("_id name").lean(),
    Category.find({ isActive: true, $or: [{ name: catalogRegex }, { slug: catalogRegex }] }).select("_id name").lean(),
  ]);
  const categoryIds = categories.length
    ? await withCatalogDescendants(categories.map(({ _id }) => _id))
    : [];
  const catalogMatches = [
    ...fieldMatches,
    ...(searchableTerms.length ? [mapSearchExpression("specs", searchableTerms)] : []),
    ...(brands.length ? [{ brand: { $in: brands.map(({ _id }) => _id) } }] : []),
    ...(categoryIds.length ? [{
      $or: [
        { category: { $in: categoryIds } },
        { subcategory: { $in: categoryIds } },
      ],
    }] : []),
  ];
  const candidates = await Product.find({
    $and: [
      { isActive: true },
      { status: { $in: ["published", "approved"] } },
      ...(catalogMatches.length ? [{ $or: catalogMatches }] : []),
    ],
  })
    .select("_id name slug sku barcode productCode brand shortDescription description price discountPrice flashSale stock images tags specs specifications warrantyMonths variants sold ratingAvg status")
    .populate("brand", "name")
    .populate("category", "name")
    .limit(500)
    .lean();

  let candidatePool = candidates;
  if (!candidatePool.length) {
    const broadTypeAliases = [
      [/\b(laptop|notebook)\b|ল্যাপটপ|লাপটপ|নোটবুক/i, ["laptop", "notebook"]],
      [/\b(mobile|phone|smartphone)\b|মোবাইল|ফোন|স্মার্টফোন/i, ["mobile", "phone", "smartphone"]],
      [/\b(monitor|display)\b|মনিটর/i, ["monitor", "display"]],
      [/\b(camera)\b|ক্যামেরা/i, ["camera"]],
      [/\b(printer)\b|প্রিন্টার/i, ["printer"]],
      [/\b(desktop|computer|pc)\b|ডেস্কটপ|কম্পিউটার|পিসি/i, ["desktop", "computer", "pc"]],
    ];
    const aliases = broadTypeAliases.find(([pattern]) => pattern.test(normalizedText))?.[1] || [];
    if (aliases.length) {
      const broadRegex = new RegExp(aliases.map(escapeRegex).join("|"), "i");
      candidatePool = await Product.find({
        isActive: true,
        status: { $in: ["published", "approved"] },
        $or: [
          { name: broadRegex },
          { tags: broadRegex },
          { shortDescription: broadRegex },
          { description: broadRegex },
          { "variants.name": broadRegex },
        ],
      })
        .select("_id name slug sku barcode productCode brand shortDescription description price discountPrice flashSale stock images tags specs specifications warrantyMonths variants sold ratingAvg status")
        .populate("brand", "name")
        .populate("category", "name")
        .limit(500)
        .lean();
    }
  }

  const budget = parseBudget(text);
  const termsLower = searchableTerms.map((term) => term.toLowerCase());
  const matches = candidatePool
    .map((product) => {
      const price = effectivePrice(product);
      if (!Number.isFinite(price) || price <= 0 || (budget && price > budget)) return null;
      const searchableText = [
        product.name,
        product.sku,
        product.barcode,
        product.productCode,
        product.brand?.name,
        product.shortDescription,
        product.description,
        product.category?.name,
        ...(product.tags || []),
        ...(product.variants || []).flatMap((variant) => [variant.name, variant.sku, variant.barcode]),
        ...(product.specifications || []).flatMap(({ label, value }) => [label, value]),
        ...(product.specs instanceof Map ? [...product.specs.values()] : Object.values(product.specs || {})),
      ].join(" ").toLowerCase();
      const matchedCategoryId = String(product.category?._id || product.category || "");
      const isCategorySubtreeMatch = categoryIds.map(String).includes(matchedCategoryId);
      const absentTermCount = termsLower.filter((term) => !searchableText.includes(term)).length;
      const categoryRelevance = isCategorySubtreeMatch
        ? (absentTermCount >= 2 ? 20 : 1)
        : 0;
      const relevance = termsLower.reduce((score, term) => score + (searchableText.includes(term) ? 1 : 0), 0)
        + (matchesAnyTerm(product.name, termsLower) ? 2 : 0)
        + categoryRelevance;
      const inStock = Number(product.stock || 0) > 0;
      return {
        product,
        price,
        inStock,
        relevance,
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.relevance - a.relevance || (b.product.ratingAvg || 0) - (a.product.ratingAvg || 0) || (b.product.sold || 0) - (a.product.sold || 0))
    .slice(0, 5);

  if (!matches.length) {
    return {
      answer: budget
        ? `এই মুহূর্তে ${budget.toLocaleString("en-BD")} টাকার মধ্যে মিলে এমন available product catalog-এ খুঁজে পাইনি। বাজেট বা product type একটু বদলে বলবেন?`
        : "আপনার কথার সঙ্গে মেলে এমন published ও available পণ্য catalog-এ খুঁজে পাইনি। পণ্যের ধরন বা model name আরেকটু নির্দিষ্ট করে বলবেন?",
      facts: { intent: "product-recommendation", budget, matchedCount: 0 },
      products: [],
    };
  }

  const products = matches.map(({ product, price, inStock }) => ({
    id: String(product._id),
    name: product.name,
    slug: product.slug,
    price,
    variant: "",
    image: product.images?.[0] || "",
    summary: String(product.shortDescription || product.description || "").slice(0, 180),
    specifications: [
      ...(product.specifications || []).map(({ label, value }) => [label, value]),
      ...(product.specs instanceof Map ? [...product.specs.entries()] : Object.entries(product.specs || {})),
    ]
      .filter(([label, value]) => label && value)
      .slice(0, 4)
      .map(([label, value]) => `${label}: ${value}`),
    warrantyMonths: Number(product.warrantyMonths || 0),
    ratingAvg: Number(product.ratingAvg || 0),
    inStock,
  }));
  const missingDetails = [
    !brandMentioned ? "কোন ব্র্যান্ডে চাচ্ছেন" : "",
    !useCaseMentioned ? "কী কাজে ব্যবহার করবেন" : "",
    !budget ? "সর্বোচ্চ বাজেট কত" : "",
  ].filter(Boolean);
  const answer = asksForPrice
    ? `Website-এ দেখানো বর্তমান catalog price: ${products.map((product) => `${product.name} — ৳${product.price.toLocaleString("en-BD")}${product.inStock ? "" : " (এই মুহূর্তে stock নেই)"}`).join("; ")}। দাম product page-এর বর্তমান listing price থেকে নেওয়া; order করার আগে product page-এ আবার মিলিয়ে নিন.`
    : asksForDetails
    ? `${products[0].name} সম্পর্কে catalog-এ যা আছে: ${products[0].summary || "বিস্তারিত description দেওয়া নেই।"}${products[0].specifications.length ? ` গুরুত্বপূর্ণ তথ্য: ${products[0].specifications.join("; ")}.` : ""}${products[0].warrantyMonths ? ` Warranty ${products[0].warrantyMonths} মাস।` : ""} চাইলে নিচের পণ্যটির বিস্তারিত খুলে specifications দেখতে পারেন।`
    : `${useCaseMentioned ? "আপনার ব্যবহার অনুযায়ী" : "আপনার খোঁজ অনুযায়ী"} available catalog থেকে এই product-গুলো মিলেছে। দাম ও stock পরিবর্তন হতে পারে; অর্ডারের আগে product page-এ সর্বশেষ তথ্য দেখুন.${budget ? ` বাজেট: ৳${budget.toLocaleString("en-BD")} পর্যন্ত.` : ""}${missingDetails.length ? ` আরও নির্দিষ্টভাবে বেছে দিতে ${missingDetails.join(" এবং ")} জানাবেন?` : ""}`;
  return {
    answer,
    facts: { intent: "product-recommendation", budget, matchedCount: products.length },
    products,
    actions: products.map((product) => ({ label: `${product.name} দেখুন`, to: `/product/${product.slug}` })),
  };
};

export const answerCustomerMessage = async (message, actor = null, history = []) => {
  if (typeof message !== "string" || !message.trim() || message.trim().length > 500) {
    throw new AppError("Message must contain 1 to 500 characters", 400);
  }
  if (history !== undefined && !Array.isArray(history)) {
    throw new AppError("Chat history must be a list of recent messages", 400);
  }
  const recentCustomerMessages = (history || [])
    .slice(-5)
    .filter((entry) => entry?.role === "user" && typeof entry.text === "string")
    .map((entry) => entry.text.slice(0, 500));
  const conversation = [...recentCustomerMessages, message.trim()].join(" ");
  const humanSupportRequest = /(human|real person|human support|agent|representative|কর্মী|মানব|লোক)|সাপোর্ট.*কথা|কথা.*সাপোর্ট|সহায়ক.*কথা|কথা.*সহায়ক/i.test(message);
  if (humanSupportRequest) {
    return {
      answer: "আমি আপনার কথোপকথনের প্রেক্ষাপট সহ Human Support টিমকে অনুরোধ পাঠাচ্ছি। অনুগ্রহ করে সংক্ষিপ্তভাবে জানান সমস্যাটি বা অর্ডার নম্বর।",
      facts: { intent: "human-support", needsHumanSupport: true },
      products: [],
      actions: [{ label: "সাপোর্ট টিমকে জানানো হয়েছে", handoff: true }],
    };
  }
  const orderRequest = /(place|place an|make|create|confirm).{0,20}order|অর্ডার.{0,20}(করতে|কনফার্ম|নেব|দিতে)|পণ্য.{0,20}কিনতে|কিনতে.{0,20}চাই|order korte|order confirm/i.test(message);
  if (orderRequest) {
    const productConversation = [...recentCustomerMessages, message.trim()].join(" ");
    const likelyCatalogIntent = /(laptop|mobile|phone|tv|monitor|camera|printer|lappy|ল্যাপটপ|মোবাইল|ফোন|মনিটর|ক্যামেরা|প্রিন্টার)/i.test(productConversation);
    if (likelyCatalogIntent) {
      const catalogResult = await recommendProducts(productConversation);
      return {
        ...catalogResult,
        answer: `${catalogResult.answer} অর্ডার কনফার্ম করতে Human Support-এর সাথে কথা বলুন। মানব সাপোর্ট এই পণ্যটি ও প্রয়োজনীয় quantity, delivery address ও payment method মিলিয়ে কনফার্ম করবেন।`,
        facts: { ...catalogResult.facts, intent: "human-order-assistance", needsHumanSupport: true },
        actions: [
          ...(catalogResult.actions || []),
          { label: "পণ্যসহ Human Support-এ পাঠান", handoff: true },
        ],
      };
    }
    return {
      answer: "অবশ্যই। কোন পণ্যের অর্ডার করতে চান—পণ্যের exact name বা model, এবং কতটি লাগবে?",
      facts: { intent: "order-assistance", needsProductName: true },
      products: [],
      actions: [],
    };
  }
  if (isTrackingRequest(message)) return trackCustomerOrders(conversation, actor);
  const currentTerms = extractTerms(message).map(normalizeCatalogTerm);
  const hasCurrentProductDetails = currentTerms.some((term) => (
    !/^\d+$/.test(term)
    && !/^\d+(?:k|thousand|lakh|lac)$/i.test(term)
    && !["gb", "mb", "tb"].includes(term)
  ));
  return recommendProducts(hasCurrentProductDetails ? message.trim() : conversation);
};

export default { answerCustomerMessage };
