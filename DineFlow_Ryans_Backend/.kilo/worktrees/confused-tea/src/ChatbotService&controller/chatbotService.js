import Order from "../model/Order.js";
import Product from "../model/Product.js";
import AppError from "../utils/AppError.js";

const dhakaDayRange = (now = new Date()) => {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Dhaka",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const values = Object.fromEntries(parts.map(({ type, value }) => [type, value]));
  const midnightUtc = Date.UTC(Number(values.year), Number(values.month) - 1, Number(values.day)) - 6 * 60 * 60 * 1000;
  return { start: new Date(midnightUtc), end: new Date(midnightUtc + 24 * 60 * 60 * 1000) };
};

export const answerBusinessQuestion = async (prompt, actor) => {
  if (typeof prompt !== "string" || !prompt.trim() || prompt.trim().length > 500) {
    throw new AppError("Prompt must contain 1 to 500 characters", 400);
  }
  if (!process.env.GEMINI_API_KEY) throw new AppError("The business assistant is not configured", 503);

  const { start, end } = dhakaDayRange();
  const companyFilter = actor.role === "admin" || !actor.company ? {} : { company: actor.company };
  const [sales, activeProducts] = await Promise.all([
    Order.aggregate([
      { $match: { ...companyFilter, createdAt: { $gte: start, $lt: end }, paymentStatus: { $in: ["paid", "collected"] } } },
      {
        $group: {
          _id: "$currency",
          paidOrderCount: { $sum: 1 },
          sales: { $sum: { $ifNull: ["$paidAmount", "$total"] } },
        },
      },
    ]),
    Product.countDocuments({ ...companyFilter, isActive: true }),
  ]);
  const facts = {
    date: start.toISOString().slice(0, 10),
    timezone: "Asia/Dhaka",
    paidSalesByCurrency: sales.map((item) => ({
      currency: item._id || "BDT",
      paidOrderCount: item.paidOrderCount,
      sales: Math.round(item.sales * 100) / 100,
    })),
    activeProductCount: activeProducts,
  };
  const model = process.env.GEMINI_MODEL || "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(process.env.GEMINI_API_KEY)}`;
  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal: AbortSignal.timeout(15000),
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: "You are a read-only ERP assistant. Answer only from the supplied aggregate facts. Never claim database access or invent figures; state when the facts do not answer the question. Keep the answer concise." }],
        },
        contents: [{
          role: "user",
          parts: [{ text: `Aggregate facts: ${JSON.stringify(facts)}\nQuestion: ${prompt.trim()}` }],
        }],
        generationConfig: { temperature: 0.1, maxOutputTokens: 300 },
      }),
    });
  } catch (error) {
    throw new AppError(`Business assistant request failed: ${error.message}`, 502);
  }
  if (!response.ok) {
    const body = await response.json().catch(() => null);
    throw new AppError(body?.error?.message || "Business assistant provider returned an error", 502);
  }
  const result = await response.json();
  const answer = result.candidates?.[0]?.content?.parts?.map((part) => part.text || "").join("").trim();
  if (!answer) throw new AppError("Business assistant returned no answer", 502);
  return { answer, facts };
};

export default { answerBusinessQuestion };
