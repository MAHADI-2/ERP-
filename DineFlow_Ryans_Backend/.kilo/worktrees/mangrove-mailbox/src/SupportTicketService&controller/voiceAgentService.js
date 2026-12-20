import axios from "axios";
import AppError from "../utils/AppError.js";
import SupportCall from "../model/SupportCall.js";

const GEMINI_API_KEY = () => process.env.GEMINI_API_KEY;
const GEMINI_LIVE_MODEL = () => process.env.GEMINI_LIVE_MODEL || "gemini-4-live";
const GEMINI_TOKEN_URL = "https://generativelanguage.googleapis.com/v1beta/auth_tokens";
const SUPPORTED_LANGUAGES = new Set(["bn-BD", "en-US"]);

const erpQuestionTool = {
  name: "query_customer_erp",
  description: "Read-only lookup for this signed-in customer's product catalog or own order status. Always call this before answering product or order questions. It cannot change data.",
  parameters: {
    type: "OBJECT",
    properties: {
      question: { type: "STRING", description: "The customer's question, kept in its original language." },
    },
    required: ["question"],
  },
};

const humanSupportTool = {
  name: "request_human_support",
  description: "Create a customer-support ticket with the customer's latest question and conversation transcript so a human employee can reply later in the support chat. This does not start a phone call.",
  parameters: { type: "OBJECT", properties: {} },
};

const navigateStoreTool = {
  name: "navigate_store",
  description: "Navigate the signed-in customer's storefront to an allowed page or product search. Use only when the customer asks to view, browse, search for, or open products/pages.",
  parameters: {
    type: "OBJECT",
    properties: {
      route: { type: "STRING", description: "Allowed storefront route, for example /, /?search=laptop, /category/mobile, /cart, /wishlist, /orders or /product/{slug}." },
    },
    required: ["route"],
  },
};

const liveConfig = {
  responseModalities: ["AUDIO"],
  speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: "Kore" } } },
  sessionResumption: {},
  inputAudioTranscription: {},
  outputAudioTranscription: {},
  tools: [{ functionDeclarations: [erpQuestionTool, humanSupportTool, navigateStoreTool] }],
  systemInstruction: {
    parts: [{
      text: [
        "You are Namita, ECOM's disclosed AI customer-support assistant, speaking in a warm female voice.",
        "Understand Bangla and English and reply in the language the customer uses.",
        "Use concise, natural speech. Do not claim to be human.",
        "Never mention Gemini, Google, or any provider or model name.",
        "The customer may speak with an accent or not say exact page or product names. Infer the most likely intent and use the ERP/page context before asking a clarifying question.",
        "When answering an AI-fallback call, kindly explain that the human support team is currently assisting other customers.",
        "For product, price, stock, warranty, or order questions, call query_customer_erp and rely only on its returned facts. Never invent catalog or order information.",
        "For vague product requests such as a laptop or mobile, ask which brand, intended use (gaming, study, office, editing), and maximum budget. Show or recommend only products returned by query_customer_erp.",
        "When the customer asks to see, browse, search, or open products or pages, call navigate_store with an allowed storefront route. Use pageSummary returned by navigate_store to identify visible product names and explain them; do not require the customer to repeat exact names.",
        "If the customer wants to place or confirm an order, collect the exact product name/model, quantity, and preferred delivery location. Never place the order yourself.",
        "If the customer explicitly requests human support, call request_human_support and tell them the support team has been notified.",
        "If verified ERP information is unavailable, the lookup fails, or the customer asks for a human, tell them the human team is busy and you will send their question for a reply in the support chat. Then call request_human_support exactly once. This creates a message/ticket; it does not transfer or place a phone call.",
        "Never place orders, take payments, cancel orders, issue refunds, change addresses, or change account details.",
        "If a request is outside verified store information or you are unsure, say so and offer human support.",
      ].join(" "),
    }],
  },
};

const getActiveAiCall = async (callId, actor) => {
  const call = await SupportCall.findOne({
    _id: callId,
    customer: actor._id,
    mode: "ai",
    status: "ai",
    aiProcessingConsentAt: { $ne: null },
    expiresAt: { $gt: new Date() },
  });
  if (!call) throw new AppError("Active AI support call not found.", 404);
  return call;
};

const makeOpeningPrompt = () => {
  const hour = Number(new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    hourCycle: "h23",
    timeZone: "Asia/Dhaka",
  }).format(new Date()));
  const greeting = hour < 12 ? "শুভ সকাল" : hour < 17 ? "শুভ দুপুর" : hour < 20 ? "শুভ সন্ধ্যা" : "শুভ রাত্রি";
  return [
    `Start warmly in Bangla with “${greeting}”.`,
    "Say: “এই মুহূর্তে আমাদের মানব সাপোর্ট টিম অন্য গ্রাহকদের সহায়তায় ব্যস্ত আছেন। আমি নামিতা, ECOM-এর AI সাপোর্ট সহকারী। আমি কীভাবে আপনাকে সাহায্য করতে পারি? আপনি বাংলা অথবা English-এ বলতে পারেন।”",
    "Do not mention Gemini, Google, or any provider or model name. If the customer prefers English, use: “Our human support team is currently assisting other customers. I'm Namita, ECOM's AI support assistant. How can I help you today?”",
    "Never imply that you are a human employee. Continue in the customer's chosen language.",
  ].join(" ");
};

const toLanguage = (text, requestedLanguage) => {
  if (SUPPORTED_LANGUAGES.has(requestedLanguage)) return requestedLanguage;
  return /[\u0980-\u09FF]/.test(text) ? "bn-BD" : "en-US";
};

export const isGeminiLiveConfigured = () => Boolean(GEMINI_API_KEY());

export const createGeminiLiveToken = async (callId, actor) => {
  await getActiveAiCall(callId, actor);
  const apiKey = GEMINI_API_KEY();
  if (!apiKey) throw new AppError("AI voice support is not configured. Please contact human support.", 503);

  const now = Date.now();
  const model = GEMINI_LIVE_MODEL();
  const payload = {
    uses: 1,
    expireTime: new Date(now + 30 * 60 * 1000).toISOString(),
    newSessionExpireTime: new Date(now + 60 * 1000).toISOString(),
    bidiGenerateContentSetup: {
      model: `models/${model}`,
      generationConfig: {
        responseModalities: liveConfig.responseModalities,
        speechConfig: liveConfig.speechConfig,
      },
      systemInstruction: liveConfig.systemInstruction,
      sessionResumption: liveConfig.sessionResumption,
      tools: liveConfig.tools,
      inputAudioTranscription: liveConfig.inputAudioTranscription,
      outputAudioTranscription: liveConfig.outputAudioTranscription,
    },
  };

  try {
    const response = await axios.post(GEMINI_TOKEN_URL, payload, {
      headers: { "x-goog-api-key": apiKey, "Content-Type": "application/json" },
      timeout: 15000,
    });
    if (typeof response.data?.name !== "string" || !response.data.name.startsWith("auth_tokens/")) {
      throw new AppError("Gemini did not return a valid short-lived session token.", 502);
    }
    return {
      token: response.data.name,
      model,
      config: liveConfig,
      openingPrompt: makeOpeningPrompt(),
      expiresAt: response.data.expireTime || new Date(now + 30 * 60 * 1000).toISOString(),
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError("AI voice support could not start. Please try again shortly.", error.code === "ECONNABORTED" ? 504 : 502);
  }
};

export const appendVoiceTranscript = async (callId, entries, actor) => {
  if (!Array.isArray(entries) || entries.length < 1 || entries.length > 2) {
    throw new AppError("Send one or two transcript entries.", 400);
  }
  const call = await getActiveAiCall(callId, actor);
  const validatedEntries = entries.map((entry) => {
    const role = entry?.role;
    const text = typeof entry?.text === "string" ? entry.text.trim() : "";
    if (!["customer", "assistant"].includes(role) || !text || text.length > 2000) {
      throw new AppError("Each transcript entry needs a valid role and up to 2000 characters.", 400);
    }
    const language = toLanguage(text, entry.language);
    return { role, text, language };
  });

  call.transcript.push(...validatedEntries);
  call.transcript = call.transcript.slice(-40);
  await call.save();
  return { saved: validatedEntries.length };
};
