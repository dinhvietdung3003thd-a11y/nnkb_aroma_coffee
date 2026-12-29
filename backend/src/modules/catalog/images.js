import sharp from "sharp";
import { ApiError } from "../auth/validator.js";
export async function sanitize(buffer) {
  try {
    const image = sharp(buffer, { limitInputPixels: 24e6, failOn: "warning" });
    const meta = await image.metadata();
    if (!["png", "jpeg", "webp"].includes(meta.format) || meta.pages > 1)
      throw Error();
    return await image
      .rotate()
      .resize({
        width: 1800,
        height: 1800,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 85 })
      .toBuffer();
  } catch {
    throw new ApiError(
      422,
      "INVALID_IMAGE",
      "Chỉ nhận ảnh JPEG, PNG, WebP hợp lệ",
    );
  }
}
