import AppError from "./AppError.js";

export const sendSms = async ({ to, message }) => {
  const { TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER, TWILIO_MESSAGING_SERVICE_SID } = process.env;

  if (!TWILIO_ACCOUNT_SID || !TWILIO_AUTH_TOKEN || (!TWILIO_PHONE_NUMBER && !TWILIO_MESSAGING_SERVICE_SID)) {
    throw new AppError("Phone OTP delivery is not configured. Set the Twilio environment variables.", 503);
  }

  const body = new URLSearchParams({ To: to, Body: message });
  if (TWILIO_MESSAGING_SERVICE_SID) body.set("MessagingServiceSid", TWILIO_MESSAGING_SERVICE_SID);
  else body.set("From", TWILIO_PHONE_NUMBER);

  let response;
  try {
    response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: `Basic ${Buffer.from(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`).toString("base64")}`,
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body,
      }
    );
  } catch {
    throw new AppError("Unable to reach Twilio to deliver the SMS OTP.", 503);
  }

  if (!response.ok) {
    throw new AppError("Unable to deliver the SMS OTP. Check the Twilio account and sender configuration.", 503);
  }
  let data = null;
  try { data = await response.json(); } catch { /* SMS delivery response body is optional */ }
  return data;
};
