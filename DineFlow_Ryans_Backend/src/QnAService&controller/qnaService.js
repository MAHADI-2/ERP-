import Product from "../model/Product.js";
import ProductQuestion from "../model/ProductQuestion.js";
import User from "../model/User.js";
import AppError from "../utils/AppError.js";
import { createNotification } from "../NotificationService&controller/notificationService.js";
import { emitEvent } from "../NotificationService&controller/notificationStream.js";

// Rate limiter for ask endpoint: max 5 asks per 10 minutes per IP/user
const askRateLimit = new Map();
const ASK_LIMIT = 5;
const ASK_WINDOW_MS = 10 * 60 * 1000;
const checkAskRateLimit = (key) => {
  const now = Date.now();
  const entry = askRateLimit.get(key) || { timestamps: [], count: 0 };
  entry.timestamps = entry.timestamps.filter((t) => now - t < ASK_WINDOW_MS);
  if (entry.timestamps.length >= ASK_LIMIT) throw new AppError("Too many questions. Please try again later.", 429);
  entry.timestamps.push(now);
  askRateLimit.set(key, entry);
};

// Helper: strip HTML tags and escape for safe storage/display
const sanitizeText = (text) => String(text || "").replace(/[<>&"']/g, (c) => ({
  "<": "&lt;",
  ">": "&gt;",
  "&": "&amp;",
  '"': "&quot;",
  "'": "&#39;",
}[c])).trim();

// public: answered questions of a product; asker can also see their own pending
export const getProductQuestions = async (productId, user = null) => {
  const filter = { product: productId, status: "answered" };
  const askerIds = user ? [user._id] : [];
  if (user) {
    filter.$or = [
      { status: "answered" },
      { user: user._id, status: "pending" },
    ];
  }
  const [questions, total] = await Promise.all([
    ProductQuestion.find(filter)
      .sort({ answeredAt: -1, createdAt: -1 })
      .select("-user -helpfulVotes")
      .lean(),
    ProductQuestion.countDocuments(filter),
  ]);
  // Mark if the current user asked each question
  const mapped = questions.map((q) => ({
    ...q,
    isAsker: user ? String(q.user) === String(user._id) : false,
    helpfulCount: q.helpfulVotes ? q.helpfulVotes.length : 0,
    isHelpful: user ? (q.helpfulVotes || []).includes(String(user._id)) : false,
  }));
  return { questions, total };
};

// Customer asks a question. Auth required. Limits: 10-500 chars, max 5/day, no duplicate.
export const askQuestion = async (user, { product, name, question }, reqIp = null) => {
  if (!user || !user._id) throw new AppError("Authentication required to ask a question", 401);
  // Rate limit: 5 asks per 10 minutes per user
  checkAskRateLimit(String(user._id));
  const cleanQuestion = sanitizeText(question);
  if (!cleanQuestion) throw new AppError("Question is required", 400);
  if (cleanQuestion.length < 10) throw new AppError("Question must be at least 10 characters", 400);
  if (cleanQuestion.length > 500) throw new AppError("Question must be at most 500 characters", 400);
  if (!(await Product.exists({ _id: product }))) throw new AppError("Product not found", 404);
  // Block links and dangerous symbols
  if (/https?:|www\.|[&<>$#]/i.test(cleanQuestion)) throw new AppError("Please don't use links or symbols (&, <, >, $, #) in your question", 400);
  const displayName = (name || user.name || "").trim();
  if (!displayName) throw new AppError("Name is required", 400);
  if (displayName.length > 80) throw new AppError("Name must be at most 80 characters", 400);

  // Max 5 questions per customer per day
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const todayCount = await ProductQuestion.countDocuments({
    user: user._id,
    createdAt: { $gte: startOfDay },
  });
  if (todayCount >= 5) throw new AppError("You can ask at most 5 questions per day", 400);

  // No duplicate text from same customer for same product
  const existing = await ProductQuestion.findOne({
    product,
    user: user._id,
    question: cleanQuestion,
  });
  if (existing) throw new AppError("You have already asked this question for this product", 400);

  const doc = await ProductQuestion.create({
    product,
    user: user._id,
    name: displayName,
    question: cleanQuestion,
    status: "pending",
  });

  // Notify staff who can answer (qa.answer permission). We emit a generic event;
  // staff-side SSE listeners pick it up. Also create notifications for each eligible staff user.
  try {
    const eligible = await User.find({
      role: { $in: ["product-manager", "customer-support-agent", "sales-representative", "admin", "business-owner"] },
      isActive: true,
    }).select("_id name role company branch");
    for (const staff of eligible) {
      await createNotification({
        user: staff._id,
        title: "New Product Question",
        message: `A customer asked a question about a product.`,
        type: "info",
        relatedId: doc._id,
        relatedModel: "ProductQuestion",
        url: `/staff/product-questions`,
      }, user, { ip: null });
    }
    // Broadcast live to all connected staff clients
    emitEvent("qa", {
      type: "new-question",
      payload: { questionId: String(doc._id), productId: String(product) },
    });
  } catch { /* notification failure must not break question flow */ }

  return doc;
};

// ---------- staff ----------
export const listAll = async (q = {}, user = null) => {
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(q.limit) || 20, 1), 100);
  const filter = {};
  if (q.status) filter.status = q.status;
  if (q.answered === "true") filter.status = "answered";
  if (q.answered === "false") filter.status = "pending";
  if (q.product) filter.product = q.product;
  const [questions, total, pendingCount] = await Promise.all([
    ProductQuestion.find(filter)
      .sort({ status: 1, createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("product", "name slug")
      .lean(),
    ProductQuestion.countDocuments(filter),
    ProductQuestion.countDocuments({ status: "pending" }),
  ]);
  return { questions, total, page, pages: Math.ceil(total / limit), pendingCount };
};

// Customer's own questions
export const getMyQuestions = async (user, q = {}) => {
  if (!user || !user._id) throw new AppError("Authentication required", 401);
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(q.limit) || 20, 1), 50);
  const filter = { user: user._id };
  if (q.status) filter.status = q.status;
  const [questions, total] = await Promise.all([
    ProductQuestion.find(filter)
      .sort({ createdAt: -1 })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate("product", "name slug price")
      .lean(),
    ProductQuestion.countDocuments(filter),
  ]);
  return { questions, total, page, pages: Math.ceil(total / limit) };
};

// Staff answers (or edits an answer). Requires qa.answer permission.
export const answer = async (id, staff, { answer: text, isPublished = true }) => {
  if (!staff || !staff._id) throw new AppError("Authentication required", 401);
  const cleanAnswer = sanitizeText(text);
  if (!cleanAnswer) throw new AppError("Answer is required", 400);
  const doc = await ProductQuestion.findById(id);
  if (!doc) throw new AppError("Question not found", 404);
  doc.answer = cleanAnswer;
  doc.answeredBy = "ECOM Support";
  doc.answeredAt = new Date();
  doc.status = "answered";
  doc.isPublished = isPublished === true || isPublished === "true";
  await doc.save();

  // Notify the customer who asked
  if (doc.user) {
    try {
      await createNotification({
        user: doc.user,
        title: "Your question was answered",
        message: `Your question about a product has been answered by ECOM Support.`,
        type: "info",
        relatedId: doc._id,
        relatedModel: "ProductQuestion",
        url: `/product/${doc.product}`,
      }, staff, { ip: null });
      // Live update for anyone viewing the product page
      emitEvent("qa", {
        type: "answer-posted",
        payload: { questionId: String(doc._id), productId: String(doc.product) },
      });
    } catch { /* notification failure must not break answer flow */ }
  }

  return doc;
};

// Staff hides a question (spam). Requires qa.moderate permission.
export const hide = async (id, staff) => {
  if (!staff || !staff._id) throw new AppError("Authentication required", 401);
  const doc = await ProductQuestion.findById(id);
  if (!doc) throw new AppError("Question not found", 404);
  doc.status = "hidden";
  doc.isPublished = false;
  await doc.save();
  return doc;
};

// Remove a question
export const remove = async (id, staff) => {
  if (!staff || !staff._id) throw new AppError("Authentication required", 401);
  const doc = await ProductQuestion.findByIdAndDelete(id);
  if (!doc) throw new AppError("Question not found", 404);
  return doc;
};

// Per-answer helpful vote (one vote per logged-in user)
export const toggleHelpful = async (id, user) => {
  if (!user || !user._id) throw new AppError("Authentication required", 401);
  const doc = await ProductQuestion.findById(id);
  if (!doc) throw new AppError("Question not found", 404);
  if (doc.status !== "answered") throw new AppError("Only answered questions can be voted helpful", 400);
  const uid = String(user._id);
  const idx = doc.helpfulVotes.findIndex((v) => String(v) === uid);
  if (idx >= 0) {
    doc.helpfulVotes.splice(idx, 1);
  } else {
    doc.helpfulVotes.push(user._id);
  }
  await doc.save();
  return { helpful: idx < 0, helpfulCount: doc.helpfulVotes.length };
};
