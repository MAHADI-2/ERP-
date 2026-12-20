import crypto from "crypto";
import jwt from "jsonwebtoken";
import User from "../model/User.js";
import Company from "../model/Company.js";
import AppError from "../utils/AppError.js";
import { sendMail } from "../utils/mailer.js";
import { OTP_EXPIRES_MIN } from "../utils/constants.js";
import { sendSms } from "../utils/sms.js";
import config from "../config.js";
import { invalidateWorkspace } from "../EmployeeService&controller/workspaceService.js";

const PHONE_EMAIL_DOMAIN = "@phone.ryans.local";
const sign = (user) => jwt.sign(
  { id: user._id, tokenVersion: user.tokenVersion },
  config.SECRET_PASS,
  { expiresIn: config.JWT_EXPIRES_IN },
);

const hash = (v) => crypto.createHash("sha256").update(String(v)).digest("hex");
const ensureBusinessOwnerCompany = async (user) => {
  if (!user.isBusinessOwner() || user.company) return;

  const defaultCompanies = await Company.find({
    name: /^Ecom$/i,
    isActive: true,
  }).select("_id").limit(2);
  if (defaultCompanies.length !== 1) {
    throw new AppError("Business Owner must be assigned to the unique active Ecom company", 403);
  }

  user.company = defaultCompanies[0]._id;
  await user.save();
  invalidateWorkspace(user._id);
};

const publicUser = (u) => ({
  id: u._id,
  name: u.name,
  email: u.email?.endsWith(PHONE_EMAIL_DOMAIN) ? null : u.email,
  phone: u.phone,
  avatar: u.avatar || "",
  role: u.role,
  company: u.company || null,
  isVerified: u.isVerified,
  addresses: u.addresses,
});

const normalizePhone = (value) => {
  let phone = String(value || "").trim().replace(/[\s()-]/g, "");
  if (!phone.startsWith("+")) {
    const digits = phone.replace(/\D/g, "");
    if (digits.startsWith("00")) phone = `+${digits.slice(2)}`;
    else if (digits.startsWith("0")) phone = `+880${digits.slice(1)}`;
    else if (digits.startsWith("880")) phone = `+${digits}`;
    else phone = `+${digits}`;
  }
  if (!/^\+[1-9]\d{7,14}$/.test(phone)) throw new AppError("Enter a valid phone number", 400);
  return phone;
};

const getContact = ({ email, phone }) => {
  if (phone) return { channel: "mobile", value: normalizePhone(phone) };
  if (email) {
    const value = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) throw new AppError("Enter a valid email address", 400);
    return { channel: "email", value };
  }
  throw new AppError("A phone number or email address is required", 400);
};

const findUserByContact = ({ email, phone }) => {
  const contact = getContact({ email, phone });
  return contact.channel === "mobile"
    ? User.findOne({ phone: contact.value }).select("+otpHash +otpExpires +otpChannel +otpPurpose")
    : User.findOne({ email: contact.value }).select("+otpHash +otpExpires +otpChannel +otpPurpose");
};

const issueOtp = async (user, purpose, channel) => {
  const otp = String(crypto.randomInt(100000, 1000000));
  const destination = channel === "mobile" ? user.phone : user.email;
  if (channel === "mobile") {
    await sendSms({
      to: destination,
      message: `Your Ryan's verification code is ${otp}. It expires in ${OTP_EXPIRES_MIN} minutes.`,
    });
  } else {
    const sent = await sendMail({
      to: destination,
      subject: `Your ${purpose} code`,
      text: `Your OTP is ${otp}. It expires in ${OTP_EXPIRES_MIN} minutes.`,
    });
    if (!sent) {
      console.warn(`Email OTP for ${destination} could not be delivered; continuing without blocking verification.`);
    }
  }
  user.otpHash = hash(otp);
  user.otpExpires = new Date(Date.now() + OTP_EXPIRES_MIN * 60 * 1000);
  user.otpChannel = channel;
  user.otpPurpose = purpose;
  await user.save();
};

const checkOtp = (user, otp) => {
  if (!user.otpHash || !user.otpExpires || user.otpExpires < new Date()) throw new AppError("OTP expired, request a new one", 400);
  if (user.otpHash !== hash(otp)) throw new AppError("Invalid OTP", 400);
};

// Register -> OTP verify -> Login (token only on login)
export const register = async ({ name, email, phone, password } = {}) => {
  if (!name?.trim() || !password) throw new AppError("Name and password are required", 400);
  const contact = getContact({ email, phone });
  const lookup = contact.channel === "mobile" ? { phone: contact.value } : { email: contact.value };
  let user = await User.findOne(lookup);
  if (user?.isVerified) throw new AppError("This account is already registered", 409);

  if (contact.channel === "mobile") {
    const conflictingEmail = await User.findOne({ email: `${contact.value.replace(/\D/g, "")}${PHONE_EMAIL_DOMAIN}` });
    if (!user && conflictingEmail) user = conflictingEmail;
  }

  if (!user) {
    user = new User({
      name: name.trim(),
      email: contact.channel === "email"
        ? contact.value
        : `${contact.value.replace(/\D/g, "")}${PHONE_EMAIL_DOMAIN}`,
      phone: contact.channel === "mobile" ? contact.value : undefined,
      password,
    });
  } else {
    Object.assign(user, {
      name: name.trim(),
      password,
      ...(contact.channel === "mobile" ? { phone: contact.value } : {}),
    });
  }

  await issueOtp(user, "verification", contact.channel);
  return {
    message: `OTP sent to your ${contact.channel === "mobile" ? "phone" : "email"}`,
    email: contact.channel === "email" ? contact.value : undefined,
    phone: contact.channel === "mobile" ? contact.value : undefined,
  };
};

export const verifyOtp = async ({ email, phone, otp } = {}) => {
  const user = await findUserByContact({ email, phone });
  if (!user) throw new AppError("User not found", 404);
  if (user.otpPurpose !== "verification") throw new AppError("No registration verification is pending", 400);
  checkOtp(user, otp);
  user.isVerified = true;
  user.otpHash = undefined;
  user.otpExpires = undefined;
  user.otpChannel = undefined;
  user.otpPurpose = undefined;
  await user.save();
  await ensureBusinessOwnerCompany(user);
  return { message: "Account verified", token: sign(user), user: publicUser(user) };
};

export const resendOtp = async ({ email, phone } = {}) => {
  const contact = getContact({ email, phone });
  const user = await findUserByContact({ email, phone });
  if (!user) throw new AppError("User not found", 404);
  if (user.isVerified || user.otpPurpose !== "verification") {
    throw new AppError("No account verification is pending", 400);
  }
  await issueOtp(user, "verification", contact.channel);
  return { message: "OTP sent" };
};

export const sendLoginOtp = async ({ email, phone } = {}) => {
  const contact = getContact({ email, phone });
  const user = await findUserByContact({ email, phone });
  if (!user || !user.isVerified) throw new AppError("No verified account was found for this contact", 404);
  await issueOtp(user, "login", contact.channel);
  return { message: `OTP sent to your ${contact.channel === "mobile" ? "phone" : "email"}` };
};

export const verifyLoginOtp = async ({ email, phone, otp } = {}) => {
  const user = await findUserByContact({ email, phone });
  if (!user || !user.isVerified) throw new AppError("Invalid OTP", 401);
  if (user.otpPurpose !== "login") throw new AppError("No login verification is pending", 400);
  checkOtp(user, otp);
  user.otpHash = undefined;
  user.otpExpires = undefined;
  user.otpChannel = undefined;
  user.otpPurpose = undefined;
  await user.save();
  await ensureBusinessOwnerCompany(user);
  return { token: sign(user), user: publicUser(user) };
};

export const login = async ({ email, phone, password } = {}) => {
  const contact = getContact({ email, phone });
  const user = await (contact.channel === "mobile"
    ? User.findOne({ phone: contact.value })
    : User.findOne({ email: contact.value })).select("+password");
  if (!user || !(await user.matchPassword(password || ""))) throw new AppError("Invalid contact or password", 401);
  if (!user.isVerified) throw new AppError("Please verify your account with OTP first", 403);
  if (!user.canLogin()) throw new AppError(`Account is ${user.status || "blocked"}. Contact your administrator.`, 403);
  await ensureBusinessOwnerCompany(user);
  return { token: sign(user), user: publicUser(user) };
};

export const logout = async (id) => {
  const user = await User.findByIdAndUpdate(id, { $inc: { tokenVersion: 1 } });
  if (!user) throw new AppError("User no longer exists", 401);
  return { message: "Logged out successfully" };
};

export const forgotPassword = async ({ email }) => {
  const user = await User.findOne({ email: (email || "").toLowerCase() });
  if (user) await issueOtp(user, "password reset");
  return { message: "If the email exists, an OTP was sent" };
};

export const resetPassword = async ({ email, otp, newPassword }) => {
  const user = await User.findOne({ email: (email || "").toLowerCase() }).select("+otpHash +otpExpires +otpPurpose");
  if (!user) throw new AppError("Invalid request", 400);
  if (user.otpPurpose !== "password reset") throw new AppError("No password reset is pending", 400);
  checkOtp(user, otp);
  user.password = newPassword;
  user.otpHash = undefined;
  user.otpExpires = undefined;
  user.otpChannel = undefined;
  user.otpPurpose = undefined;
  await user.save();
  return { message: "Password updated" };
};

export const getMe = async (id) => publicUser(await User.findById(id));

export const updateMe = async (id, { name, phone, avatar }) => {
  const user = await User.findById(id);
  if (name !== undefined) user.name = name;
  if (phone !== undefined) user.phone = phone;
  if (avatar !== undefined) user.avatar = avatar;
  await user.save();
  return publicUser(user);
};

export const changePassword = async (id, { oldPassword, newPassword }) => {
  const user = await User.findById(id).select("+password");
  if (!(await user.matchPassword(oldPassword))) throw new AppError("Old password is wrong", 400);
  user.password = newPassword;
  await user.save();
  return { message: "Password changed" };
};

export const addAddress = async (id, body) => {
  const user = await User.findById(id);
  if (!body.address || !(body.district || body.city)) {
    throw new AppError("Detailed address and district are required", 400);
  }
  if (body.isDefault || !user.addresses.length) user.addresses.forEach((a) => (a.isDefault = false));
  user.addresses.push({
    label: body.label || "Home",
    name: body.name,
    phone: body.phone,
    address: body.address,
    division: body.division || body.area,
    district: body.district || body.city,
    city: body.district || body.city,
    area: body.division || body.area,
    isDefault: body.isDefault || !user.addresses.length,
  });
  await user.save();
  return user.addresses;
};

export const updateAddress = async (id, addressId, body) => {
  const user = await User.findById(id);
  const address = user.addresses.id(addressId);
  if (!address) throw new AppError("Address not found", 404);
  if (!body.address || !(body.district || body.city)) {
    throw new AppError("Detailed address and district are required", 400);
  }
  address.label = body.label || address.label || "Home";
  if (body.name !== undefined) address.name = body.name;
  if (body.phone !== undefined) address.phone = body.phone;
  address.address = body.address;
  address.division = body.division || body.area || "";
  address.district = body.district || body.city;
  address.city = body.district || body.city;
  address.area = body.division || body.area || "";
  await user.save();
  return user.addresses;
};

export const deleteAddress = async (id, addressId) => {
  const user = await User.findById(id);
  user.addresses = user.addresses.filter((a) => String(a._id) !== addressId);
  await user.save();
  return user.addresses;
};

export const uploadAvatar = async (id, file) => {
  if (!file) throw new AppError("No avatar file uploaded", 400);
  const allowed = /^image\/(jpeg|jpg|png|webp|gif)$/;
  if (!allowed.test(file.mimetype)) throw new AppError("Only image files (jpg, png, webp, gif) are allowed", 400);

  const user = await User.findById(id);
  if (!user) throw new AppError("User not found", 404);

  user.avatar = file.path;
  await user.save();
  return publicUser(user);
};
