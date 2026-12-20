import catchAsync from "../utils/catchAsync.js";
import * as s from "./authService.js";

const ok = (res, data, code = 200) => res.status(code).json({ status: "success", data });

export const register = catchAsync(async (req, res) => ok(res, await s.register(req.body), 201));
export const verifyOtp = catchAsync(async (req, res) => ok(res, await s.verifyOtp(req.body)));
export const resendOtp = catchAsync(async (req, res) => ok(res, await s.resendOtp(req.body)));
export const login = catchAsync(async (req, res) => ok(res, await s.login(req.body)));
export const sendLoginOtp = catchAsync(async (req, res) => ok(res, await s.sendLoginOtp(req.body)));
export const verifyLoginOtp = catchAsync(async (req, res) => ok(res, await s.verifyLoginOtp(req.body)));
export const forgotPassword = catchAsync(async (req, res) => ok(res, await s.forgotPassword(req.body)));
export const resetPassword = catchAsync(async (req, res) => ok(res, await s.resetPassword(req.body)));
export const logout = catchAsync(async (req, res) => ok(res, await s.logout(req.user._id)));
export const getMe = catchAsync(async (req, res) => ok(res, await s.getMe(req.user._id)));
export const updateMe = catchAsync(async (req, res) => ok(res, await s.updateMe(req.user._id, req.body)));
export const changePassword = catchAsync(async (req, res) => ok(res, await s.changePassword(req.user._id, req.body)));
export const addAddress = catchAsync(async (req, res) => ok(res, await s.addAddress(req.user._id, req.body), 201));
export const updateAddress = catchAsync(async (req, res) => ok(res, await s.updateAddress(req.user._id, req.params.id, req.body)));
export const deleteAddress = catchAsync(async (req, res) => ok(res, await s.deleteAddress(req.user._id, req.params.id)));
export const uploadAvatar = catchAsync(async (req, res) => ok(res, await s.uploadAvatar(req.user._id, req.file)));
