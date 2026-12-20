import catchAsync from "../utils/catchAsync.js";
import * as s from "./compareService.js";

export const compare = catchAsync(async (req, res) => res.json({ status: "success", data: await s.compare(req.query.ids) }));
