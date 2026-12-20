export const getLoginContactError = (channel, contact, countryCode) => {
  if (channel === "email") {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(contact || "").trim())
      ? ""
      : "Enter a valid email address";
  }

  let digits = String(contact || "").replace(/\D/g, "");
  const dialDigits = String(countryCode || "").replace(/\D/g, "");
  if (dialDigits && digits.startsWith(dialDigits)) digits = digits.slice(dialDigits.length);
  if (digits.startsWith("0")) digits = digits.slice(1);
  return digits.length >= 7 && digits.length <= 14 ? "" : "Enter a valid phone number";
};
