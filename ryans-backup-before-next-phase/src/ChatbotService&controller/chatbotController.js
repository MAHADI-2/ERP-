import catchAsync from "../utils/catchAsync.js";
import { answerBusinessQuestion } from "./chatbotService.js";

export const chat = catchAsync(async (req, res) => {
  const data = await answerBusinessQuestion(req.body.prompt, req.user);
  res.json({ status: "success", data });
});
