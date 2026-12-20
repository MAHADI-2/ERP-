import Product from "../model/Product.js";
import ProductQuestion from "../model/ProductQuestion.js";
import AppError from "../utils/AppError.js";

// public: answered + published questions of a product
export const getProductQuestions = async (productId, q = {}) => {
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(q.limit) || 10, 1), 50);
  const filter = { product: productId, isPublished: true };
  const [questions, total] = await Promise.all([
    ProductQuestion.find(filter).sort({ answeredAt: -1 }).skip((page - 1) * limit).limit(limit).select("-user"),
    ProductQuestion.countDocuments(filter),
  ]);
  return { questions, total, page, pages: Math.ceil(total / limit) };
};

export const askQuestion = async (user, { product, name, question }) => {
  if (!question || !question.trim()) throw new AppError("Question is required", 400);
  if (!(await Product.exists({ _id: product }))) throw new AppError("Product not found", 404);
  // Ryans does not allow links/symbols in questions
  if (/https?:|www\.|[&<>$#]/i.test(question)) throw new AppError("Please don't use links or symbols (&, <, >, $, #) in your question", 400);
  const displayName = (name || user?.name || "").trim();
  if (!displayName) throw new AppError("Name is required", 400);
  return ProductQuestion.create({ product, user: user?._id || null, name: displayName, question: question.trim() });
};

// ---------- admin ----------
export const listAll = async (q = {}) => {
  const page = Math.max(parseInt(q.page) || 1, 1);
  const limit = Math.min(Math.max(parseInt(q.limit) || 20, 1), 100);
  const filter = {};
  if (q.answered === "true") filter.answer = { $ne: "" };
  if (q.answered === "false") filter.answer = "";
  const [questions, total] = await Promise.all([
    ProductQuestion.find(filter).sort({ createdAt: -1 }).skip((page - 1) * limit).limit(limit).populate("product", "name slug"),
    ProductQuestion.countDocuments(filter),
  ]);
  return { questions, total, page, pages: Math.ceil(total / limit) };
};

export const answer = async (id, admin, { answer: text, isPublished = true }) => {
  if (!text || !text.trim()) throw new AppError("Answer is required", 400);
  const doc = await ProductQuestion.findById(id);
  if (!doc) throw new AppError("Question not found", 404);
  doc.answer = text.trim();
  doc.answeredBy = "Ryans Computers Ltd.";
  doc.answeredAt = new Date();
  doc.isPublished = isPublished === true || isPublished === "true";
  await doc.save();
  return doc;
};

export const remove = async (id) => {
  const doc = await ProductQuestion.findByIdAndDelete(id);
  if (!doc) throw new AppError("Question not found", 404);
  return doc;
};
