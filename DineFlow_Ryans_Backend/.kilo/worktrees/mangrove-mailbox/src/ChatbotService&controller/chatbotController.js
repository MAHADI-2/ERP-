import catchAsync from "../utils/catchAsync.js";
import { answerBusinessQuestion } from "./chatbotService.js";
import { answerCustomerMessage } from "./customerAssistantService.js";

export const chat = catchAsync(async (req, res) => {
  const data = await answerBusinessQuestion(req.body.prompt, req.user);
  res.json({ status: "success", data });
});

export const customerChat = catchAsync(async (req, res) => {
  const data = await answerCustomerMessage(req.body?.message, req.user, req.body?.history);
  res.json({ status: "success", data });
});
