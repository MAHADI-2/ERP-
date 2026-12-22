import catchAsync from "../utils/catchAsync.js";
import * as s from "./qnaService.js";

export const getProductQuestions = catchAsync(async (req, res) => res.json({ status: "success", ...(await s.getProductQuestions(req.params.productId, req.user || null)) }));
export const askQuestion = catchAsync(async (req, res) => res.status(201).json({ status: "success", message: "Question submitted. It will appear after our team answers it.", data: await s.askQuestion(req.user, req.body, req.ip) }));
export const listAll = catchAsync(async (req, res) => res.json({ status: "success", ...(await s.listAll(req.query, req.user || null)) }));
export const answer = catchAsync(async (req, res) => res.json({ status: "success", data: await s.answer(req.params.id, req.user, req.body) }));
export const hideQuestion = catchAsync(async (req, res) => res.json({ status: "success", data: await s.hide(req.params.id, req.user) }));
export const remove = catchAsync(async (req, res) => {
  await s.remove(req.params.id, req.user);
  res.json({ status: "success", message: "Question deleted" });
});
export const getMyQuestions = catchAsync(async (req, res) => res.json({ status: "success", ...(await s.getMyQuestions(req.user, req.query)) }));
export const toggleHelpful = catchAsync(async (req, res) => res.json({ status: "success", ...(await s.toggleHelpful(req.params.id, req.user)) }));
