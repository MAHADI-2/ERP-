import { sendSms as sendTwilioSms } from "../utils/sms.js";
import { createHash } from "node:crypto";
import SmsLog from "../model/SmsLog.js";

const logSms = async ({ to, message, result, initiatedBy, sourceType, sourceId }) => {
  await SmsLog.create({
    to,
    messageFingerprint: createHash("sha256").update(message).digest("hex"),
    messageLength: message.length,
    provider: result.provider,
    providerMessageId: result.messageId,
    status: result.success ? "sent" : "failed",
    error: result.error,
    sourceType,
    sourceId,
    initiatedBy,
    sentAt: result.success ? new Date() : undefined,
  });
};

export const getSmsConfig = () => {
  const twilio = Boolean(process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && (process.env.TWILIO_PHONE_NUMBER || process.env.TWILIO_MESSAGING_SERVICE_SID));
  const generic = Boolean(process.env.SMS_GATEWAY_URL && process.env.SMS_API_KEY);
  return {
    configured: twilio || generic,
    provider: twilio ? "twilio" : generic ? "generic" : null,
    // never return secrets
  };
};

export const sendSms = async ({ to, message, initiatedBy, sourceType, sourceId }) => {
  const config = getSmsConfig();
  if (!config.configured) {
    const result = { success: false, provider: null, messageId: null, error: "SMS service is not configured. Set SMS gateway environment variables." };
    await logSms({ to, message, result, initiatedBy, sourceType, sourceId });
    return result;
  }
  let result;
  try {
    if (config.provider === "twilio") {
      const response = await sendTwilioSms({ to, message });
      result = { success: true, provider: "twilio", messageId: response?.sid || null, error: null };
    } else {
      const body = JSON.stringify({ to, message });
      const response = await fetch(process.env.SMS_GATEWAY_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${process.env.SMS_API_KEY}`,
        },
        body,
      });
      if (!response.ok) {
        result = { success: false, provider: "generic", messageId: null, error: `Gateway returned ${response.status}` };
      } else {
        let data = null;
        try { data = await response.json(); } catch { /* response body is optional */ }
        result = { success: true, provider: "generic", messageId: data && (data.messageId || data.id || null), error: null };
      }
    }
  } catch (err) {
    result = { success: false, provider: config.provider, messageId: null, error: err.message || "SMS delivery failed" };
  }
  await logSms({ to, message, result, initiatedBy, sourceType, sourceId });
  return result;
};
