import { drafts, enrich } from "./draft.js";
import { Router } from "express";
import { randomUUID } from "node:crypto";
import { writeFile, unlink } from "node:fs/promises";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import { enabled } from "../ai/provider.js";
import { staffAccess } from "../catalog/routes.js";
import { found, record } from "../catalog/service.js";
import { checksum, receive } from "../catalog/files.js";
import { once } from "../catalog/bulk.js";
import { one, query } from "../auth/repository.js";
import { id, requireValue as check, ApiError } from "../auth/validator.js";
import { lastId } from "../orders/events.js";
import { service } from "./extract.js";
import { inspect } from "./scan.js";
const scope =
  " j.store_id=$store AND j.user_id=$actor AND j.type='OCR' AND j.expires_at>UTC_TIMESTAMP()";
const fields =
  "j.id,j.status,j.version,j.attempts,j.progress,j.created_at createdAt,j.expires_at expiresAt,j.error_code errorCode";
export function ocrRoutes(cfg) {
  const r = Router();
  r.use(staffAccess(cfg)("ai.ocr"), (_req, _res, next) => {
    check(enabled("OCR"), 404, "DISABLED", "Tính năng OCR đang tắt");
    next();
  });
  r.post(
    "/jobs",
    rateLimit({
      windowMs: 60000,
      limit: 10,
      handler: () => {
        throw new ApiError(429, "RATE_LIMIT", "Thử lại sau");
      },
    }),
    receive,
    async (req, res) => {
      const ctx = req.ctx;
      const language = z
        .enum(["vie", "eng", "vie+eng"])
        .default("vie")
        .parse(req.body.language);
      const buffer = req.file.buffer,
        size = buffer.length;
      const media = await inspect(buffer),
        sha = checksum(buffer);
      const key = randomUUID();
      const path = "/invoices/" + key;
      const days = z.coerce
        .number()
        .int()
        .min(1)
        .max(90)
        .parse(process.env.OCR_RETENTION_DAYS || 7);
      await writeFile(path, buffer, { flag: "wx", mode: 0o640 });
      let keep = false;
      try {
        const data = await once(
          ctx,
          "ocr.upload",
          req.get("Idempotency-Key"),
          { sha, language },
          async (t) => {
            await one(
              "SELECT id FROM users WHERE id=$actor FOR UPDATE",
              ctx,
              t,
            );
            const usage = await one(
              "SELECT SUM(size_bytes) bytes FROM ai_jobs WHERE store_id=$store AND user_id=$actor AND created_at>=UTC_TIMESTAMP()-INTERVAL 1 DAY",
              ctx,
              t,
            );
            check(
              Number(usage.bytes) + size <= 100 * 1048576,
              429,
              "QUOTA",
              "Vượt dung lượng trong ngày",
            );
            const duplicate = !!(await one(
              "SELECT id FROM ai_jobs WHERE store_id=$store AND sha256=$sha AND type='OCR' AND status NOT IN ('FAILED','CANCELLED') LIMIT 1",
              { ...ctx, sha },
              t,
            ));
            await query(
              "INSERT INTO ai_jobs(store_id,user_id,type,input_ref,sha256,size_bytes,media_type,options_json,expires_at) VALUES($store,$actor,'OCR',$key,$sha,$size,$media,$options,TIMESTAMPADD(DAY,$days,UTC_TIMESTAMP()))",
              {
                ...ctx,
                key,
                sha,
                size,
                media,
                days,
                options: JSON.stringify({ language, duplicate }),
              },
              t,
            );
            const jobId = await lastId(t);
            await record(ctx, t, "ocr", jobId, "upload", null, {
              sha,
              size,
              media,
              duplicate,
            });
            return { jobId, duplicate, ref: key };
          },
        );
        keep = data.ref === key;
        res.ok({ jobId: data.jobId, duplicate: data.duplicate }, 202);
      } finally {
        if (!keep) await unlink(path);
      }
    },
  );
  r.get("/jobs", async (req, res) =>
    res.ok(
      await query(
        "SELECT " +
          fields +
          " FROM ai_jobs j WHERE " +
          scope +
          " ORDER BY j.id DESC LIMIT 30",
        req.ctx,
      ),
    ),
  );
  r.get("/jobs/:id", async (req, res) => {
    const b = { ...req.ctx, id: id.parse(req.params.id) };
    const row = await one(
      "SELECT " +
        fields +
        ",j.options_json options,d.id draftId,d.version draftVersion,d.status reviewStatus,d.extracted_json extraction,d.reviewed_json review,d.purchase_order_id purchaseOrderId FROM ai_jobs j LEFT JOIN ocr_drafts d ON d.job_id=j.id WHERE " +
        scope +
        " AND j.id=$id",
      b,
    );
    found(row);
    await enrich(row, req.ctx.store);
    res.ok(row);
  });
  r.get("/jobs/:id/pages/:page", async (req, res) => {
    const job = await one(
      "SELECT j.input_ref,j.sha256,j.options_json FROM ai_jobs j WHERE " +
        scope +
        " AND j.id=$id AND j.status='SUCCEEDED'",
      { ...req.ctx, id: id.parse(req.params.id) },
    );
    found(job);
    const page = z.coerce.number().int().min(1).max(10).parse(req.params.page);
    const data = await service(job, page).catch(() => {
      throw new ApiError(503, "PREVIEW", "Không thể xem trang");
    });
    res.type("png").send(data);
  });
  drafts(r);
  return r;
}
