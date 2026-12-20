import catchAsync from "../utils/catchAsync.js";
import * as s from "./campaignService.js";

export const listCampaigns = catchAsync(async (req, res) => {
  const result = await s.listCampaigns(req.query, req.user);
  res.json({ status: "success", data: result });
});
export const createCampaign = catchAsync(async (req, res) => {
  const data = await s.createCampaign(req.body, req.user, req);
  res.status(201).json({ status: "success", data });
});
export const updateCampaign = catchAsync(async (req, res) => {
  const data = await s.updateCampaign(req.params.id, req.body, req.user, req);
  res.json({ status: "success", data });
});
export const toggleCampaignStatus = catchAsync(async (req, res) => {
  const data = await s.toggleCampaignStatus(req.params.id, req.user, req);
  res.json({ status: "success", data });
});
export const deleteCampaign = catchAsync(async (req, res) => {
  await s.deleteCampaign(req.params.id, req.user, req);
  res.json({ status: "success", message: "Campaign deleted" });
});
export const campaignAnalytics = catchAsync(async (req, res) => {
  const data = await s.campaignAnalytics(req.params.id, req.user);
  res.json({ status: "success", data });
});
