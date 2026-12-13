// shared/storage.js — adapter for image upload (risk R4).
// STORAGE_PROVIDER=local (default, writes to ./public/uploads) | cloudinary
import path from "path";
import fs from "fs/promises";
import logger from "./logger.js";

const provider = process.env.STORAGE_PROVIDER || "local";

export const uploadImage = async (localFilePath) => {
  if (provider === "local") {
    const dir = path.resolve("public/uploads");
    await fs.mkdir(dir, { recursive: true });
    const name = path.basename(localFilePath);
    await fs.rename(localFilePath, path.join(dir, name));
    return `${process.env.PUBLIC_BASE_URL || ""}/uploads/${name}`;
  }
  const { v2: cloudinary } = await import("cloudinary");
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key: process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
  });
  const result = await cloudinary.uploader.upload(localFilePath);
  await fs.unlink(localFilePath).catch(() => {});
  logger.info("uploaded to cloudinary");
  return result.secure_url;
};
