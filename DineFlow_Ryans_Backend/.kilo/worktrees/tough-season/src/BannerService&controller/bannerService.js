import Banner from "../model/Banner.js";
import AppError from "../utils/AppError.js";

export const getBanners = (position) => Banner.find({ isActive: true, ...(position && { position }) }).sort({ sortOrder: 1 });
export const createBanner = (body) => Banner.create(body);
export const updateBanner = async (id, body) => {
  const b = await Banner.findByIdAndUpdate(id, body, { returnDocument: "after" });
  if (!b) throw new AppError("Banner not found", 404);
  return b;
};
export const deleteBanner = async (id) => {
  if (!(await Banner.findByIdAndDelete(id))) throw new AppError("Banner not found", 404);
};
