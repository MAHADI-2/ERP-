import { randomUUID } from "node:crypto";
import multer from "multer";
import { v2 as cloudinary } from "cloudinary";
import { CloudinaryStorage } from "multer-storage-cloudinary";
import AppError from "./AppError.js";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const imageTypes = new Set(["image/jpeg", "image/png", "image/webp", "image/gif"]);
const taskAttachmentTypes = new Set(["application/pdf", "text/csv", "image/jpeg", "image/png", "image/webp"]);
const assertCloudinaryConfigured = (_req, _res, next) => {
  if (!process.env.CLOUDINARY_CLOUD_NAME || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
    return next(new AppError("Cloudinary image uploads are not configured", 503));
  }
  return next();
};

const createUploader = (folder, field, maxCount) => {
  const storage = new CloudinaryStorage({
    cloudinary,
    params: async (_req, file) => ({
      folder,
      public_id: `${Date.now()}-${randomUUID()}`,
      allowed_formats: ["jpg", "jpeg", "png", "webp", "gif"],
      resource_type: "image",
    }),
  });
  const uploader = multer({
    storage,
    limits: { fileSize: 5 * 1024 * 1024, files: maxCount },
    fileFilter: (_req, file, callback) => {
      if (!imageTypes.has(file.mimetype)) {
        callback(new AppError("Only JPEG, PNG, WebP, or GIF images are allowed", 400));
        return;
      }
      callback(null, true);
    },
  });
  const parse = maxCount === 1
    ? uploader.single(field)
    : uploader.array(field, maxCount);

  return (req, res, next) => {
    assertCloudinaryConfigured(req, res, (error) => {
      if (error) return next(error);
      parse(req, res, next);
    });
  };
};

export const uploadAvatarImage = createUploader("dineflow/avatars", "avatar", 1);
export const uploadProductImages = createUploader("dineflow/products", "images", 8);

const taskAttachmentStorage = new CloudinaryStorage({
  cloudinary,
  params: async (_req, file) => ({
    folder: "dineflow/task-results",
    public_id: `${Date.now()}-${randomUUID()}`,
    allowed_formats: ["pdf", "csv", "jpg", "jpeg", "png", "webp"],
    resource_type: "auto",
  }),
});
const taskAttachmentParser = multer({
  storage: taskAttachmentStorage,
  limits: { fileSize: 15 * 1024 * 1024, files: 10 },
  fileFilter: (_req, file, callback) => {
    if (!taskAttachmentTypes.has(file.mimetype)) {
      callback(new AppError("Task attachments must be PDF, CSV, JPEG, PNG, or WebP files", 400));
      return;
    }
    callback(null, true);
  },
}).array("attachments", 10);

export const uploadTaskAttachments = (req, res, next) => {
  if (!req.is("multipart/form-data")) return next();
  assertCloudinaryConfigured(req, res, (error) => {
    if (error) return next(error);
    taskAttachmentParser(req, res, next);
  });
};
