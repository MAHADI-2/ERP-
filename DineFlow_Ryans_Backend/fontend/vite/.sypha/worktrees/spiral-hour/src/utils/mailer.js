import { Resend } from "resend";

const getResendClient = () => {
  const apiKey = process.env.RESEND_API_KEY;
  if (!apiKey) return null;
  return new Resend(apiKey);
};

// never throws - email failure must not break the main flow
// In local development, allow OTP sign-up to continue even when mail configuration is absent.
export const sendMail = async ({ to, subject, text, html }) => {
  const resend = getResendClient();

  if (!resend) {
    const isLocalDev = (process.env.NODE_ENV || "development") !== "production";
    if (isLocalDev) {
      console.warn(`Mail delivery disabled in ${process.env.NODE_ENV || "development"} mode. OTP preview is available in logs for ${to}.`);
      return true;
    }
    return false;
  }

  try {
    const { data, error } = await resend.emails.send({
      from: process.env.MAIL_FROM || "onboarding@resend.dev",
      to: [to],
      subject: subject,
      text: text,
      html: html,
    });

    if (error) {
      console.error("Resend Mail error:", error);
      return false;
    }

    console.log("Email sent successfully:", data.id);
    return true;
  } catch (err) {
    console.error("Mail exception error:", err.message);
    return false;
  }
};