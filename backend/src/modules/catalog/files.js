import multer from "multer";
import { sanitize } from "./images.js";
import { randomUUID, createHash } from "node:crypto";
import { readFile, mkdir, writeFile, unlink } from "node:fs/promises";
import { resolve } from "node:path";
import { query, one, transaction } from "../auth/repository.js";
import { id, requireValue as check, ApiError } from "../auth/validator.js";
import { found, conflict, record } from "./service.js";
const base = resolve(process.env.FILE_STORAGE_PATH || "./storage");
export const readStored = (key) => readFile(resolve(base, key));
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { files: 1, fields: 3, fileSize: 10 * 1024 * 1024 },
}).single("file");
export function receive(req, res, next) {
  upload(req, res, (error) => {
    if (error)
      return next(
        new ApiError(
          error.code === "LIMIT_FILE_SIZE" ? 413 : 422,
          "INVALID_UPLOAD",
          "Tệp quá lớn hoặc sai định dạng",
        ),
      );
    if (!req.file) return next(new ApiError(422, "NO_FILE", "Thiếu tệp"));
    next();
  });
}
export const checksum = (b) => createHash("sha256").update(b).digest("hex");
export async function storeFile(ctx, buffer, purpose, mime, action) {
  const key = randomUUID();
  await mkdir(base, { recursive: true });
  const path = resolve(base, key);
  await writeFile(path, buffer, { flag: "wx", mode: 0o600 });
  try {
    return await transaction(async (t) => {
      await one(
        "SELECT id FROM users WHERE id=$actor FOR UPDATE",
        { actor: ctx.actor },
        t,
      );
      const usage = await one(
        "SELECT SUM(size_bytes) n FROM files WHERE uploaded_by=$actor AND created_at>UTC_TIMESTAMP()-INTERVAL 1 DAY",
        { actor: ctx.actor },
        t,
      );
      check(
        Number(usage.n) + buffer.length <= 104857600,
        429,
        "QUOTA",
        "Đã hết dung lượng tải lên trong ngày",
      );
      const sha = checksum(buffer);
      await query(
        "INSERT INTO files(store_id,storage_key,sha256,media_type,size_bytes,purpose,uploaded_by,status) VALUES($store,$key,$sha,$mime,$size,$purpose,$actor,'ACTIVE')",
        {
          store: ctx.store,
          actor: ctx.actor,
          key,
          sha,
          mime,
          size: buffer.length,
          purpose,
        },
        t,
      );
      const file = await one(
        "SELECT id,storage_key AS storageKey,media_type AS mediaType,size_bytes AS sizeBytes FROM files WHERE storage_key=$key",
        { key },
        t,
      );
      return action ? await action(file, t) : file;
    });
  } catch (e) {
    await unlink(path).catch(() => {});
    throw e;
  }
}
export function installFiles(router, access) {
  router.post("/files", access("product.update"), receive, async (req, res) => {
    check(
      req.body.purpose === "MENU",
      422,
      "INVALID_PURPOSE",
      "Mục đích không hợp lệ",
    );
    res.ok(
      await storeFile(
        req.ctx,
        await sanitize(req.file.buffer),
        "MENU",
        "image/webp",
      ),
      201,
    );
  });
  router.get("/files/:id", access("product.read"), async (req, res) => {
    const file = await one(
      "SELECT storage_key FROM files WHERE store_id=$store AND (id=CAST($id AS CHAR) OR storage_key=$key) AND purpose='MENU' AND status='ACTIVE'",
      {
        store: req.ctx.store,
        key: req.params.id,
        id: id.safeParse(req.params.id).success ? req.params.id : "0",
      },
    );
    found(file);
    res
      .type("image/webp")
      .sendFile(file.storage_key, { root: base, dotfiles: "deny" });
  });
  router.delete("/files/:id", access("product.delete"), async (req, res) => {
    const fileId = id.parse(req.params.id);
    await transaction(async (t) => {
      const file = await one(
        "SELECT storage_key FROM files WHERE id=$fileId AND store_id=$store AND purpose='MENU' AND status='ACTIVE' FOR UPDATE",
        { fileId, store: req.ctx.store },
        t,
      );
      found(file);
      conflict(
        !(await one(
          "SELECT id FROM products WHERE image_key=$key UNION ALL SELECT id FROM categories WHERE image_key=$key LIMIT 1",
          { key: file.storage_key },
          t,
        )),
      );
      await query(
        "UPDATE files SET status='ARCHIVED' WHERE id=$fileId",
        { fileId },
        t,
      );
      await record(req.ctx, t, "file", fileId, "archive", null, null);
    });
    res.status(204).end();
  });
}
