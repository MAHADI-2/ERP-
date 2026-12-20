import AppError from "./AppError.js";

export const normalizePhoneNumber = (phone) => {
  let normalized = String(phone || "").replace(/[^\d+]/g, "");
  if (/^0\d/.test(normalized)) normalized = `+880${normalized.slice(1)}`;
  else if (/^880\d/.test(normalized) && !normalized.startsWith("+")) normalized = `+${normalized}`;
  else if (/^\d+$/.test(normalized)) normalized = `+${normalized}`;
  return normalized;
};

export const getWhatsAppChatUrl = (phone, message = "") => {
  const normalized = normalizePhoneNumber(phone).replace(/^\+/, "");
  if (!normalized) return null;
  const text = String(message || "").trim();
  return `https://wa.me/${normalized}${text ? `?text=${encodeURIComponent(text)}` : ""}`;
};

export const getWhatsAppConfig = () => ({
  configured: Boolean(process.env.WHATSAPP_PHONE_NUMBER_ID && process.env.WHATSAPP_ACCESS_TOKEN),
  phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID || null,
});

export const sendWhatsAppText = async ({ to, message }) => {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;
  if (!phoneNumberId || !accessToken) {
    return { success: false, provider: "meta", messageId: null, error: "WhatsApp Cloud API is not configured." };
  }

  const version = process.env.WHATSAPP_API_VERSION || "v22.0";
  const toNormalized = normalizePhoneNumber(to).replace(/^\+/, "");
  if (!toNormalized) throw new AppError("A valid customer phone number is required.", 400);

  try {
    const response = await fetch(`https://graph.facebook.com/${version}/${phoneNumberId}/messages`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        recipient_type: "individual",
        to: toNormalized,
        type: "text",
        text: { preview_url: false, body: String(message || "").slice(0, 4096) },
      }),
    });
    const data = await response.json().catch(() => null);
    if (!response.ok) {
      return { success: false, provider: "meta", messageId: null, error: data?.error?.message || `WhatsApp API returned ${response.status}` };
    }
    return { success: true, provider: "meta", messageId: data?.messages?.[0]?.id || null, error: null };
  } catch (error) {
    return { success: false, provider: "meta", messageId: null, error: error.message || "WhatsApp delivery failed" };
  }
};
