import { z } from "zod";
import { one, query } from "../auth/repository.js";
import { requireValue as check, id } from "../auth/validator.js";
import { conflict, found, record } from "../catalog/service.js";
import { once } from "../catalog/bulk.js";
import { checksum } from "../catalog/files.js";
import { savePO } from "../inventory/purchase.js";
import { fields, masters, validate, propose } from "./review.js";

const rev = z.strictObject({ version: z.number().int().positive() });
export async function enrich(row, store) {
  if (!row.extraction) return;
  const master = await masters(undefined, store);
  row.reviewed = !!row.review;
  row.review ??= propose(row.extraction.candidates, master);
  row.issues = (await validate(undefined, store, row.review, master)).issues;
  row.choices = {
    suppliers: master.suppliers,
    ingredients: master.ingredients,
  };
}
async function lock(ctx, t, key, version) {
  const row = await one(
    "SELECT d.*,j.sha256 FROM ocr_drafts d JOIN ai_jobs j ON j.id=d.job_id WHERE d.id=$key AND j.store_id=$store AND j.user_id=$actor AND j.expires_at>UTC_TIMESTAMP() FOR UPDATE",
    { ...ctx, key },
    t,
  );
  found(row);
  conflict(row.version === version && row.status === "REVIEW");
  return row;
}
export async function confirm(ctx, t, key, version) {
  check(
    ctx.user.permissions.includes("purchase.manage"),
    403,
    "FORBIDDEN",
    "Chưa có quyền tạo đơn mua",
  );
  const row = await lock(ctx, t, key, version);
  const doc = fields.parse(row.reviewed_json);
  const { issues, lines } = await validate(
    t,
    ctx.store,
    doc,
    await masters(t, ctx.store),
  );
  check(!issues.length, 422, "INVALID_INVOICE", issues[0]);
  await one("SELECT id FROM stores WHERE id=$store FOR UPDATE", ctx, t);
  const duplicate = await one(
    "SELECT d.id FROM ocr_drafts d JOIN ai_jobs j ON d.job_id=j.id WHERE j.store_id=$store AND j.sha256=$sha AND d.status='CONFIRMED' LIMIT 1 FOR UPDATE",
    { ...ctx, sha: row.sha256 },
    t,
  );
  check(!duplicate, 409, "DUPLICATE", "Tệp đã được xác nhận");
  const po = await savePO(t, ctx, null, {
    supplierId: doc.supplierId,
    invoiceRef: doc.invoiceNumber,
    lines,
  });
  conflict(Number(po.total) === doc.subtotal);
  await query(
    "UPDATE ocr_drafts SET version=version+1,status='CONFIRMED',purchase_order_id=$po,supplier_id=$supplier,invoice_ref=$invoice,reviewed_by=$actor WHERE id=$key",
    {
      ...ctx,
      key,
      po: po.id,
      supplier: doc.supplierId,
      invoice: doc.invoiceNumber,
    },
    t,
  );
  await record(ctx, t, "ocr", key, "confirm", null, {
    purchaseOrderId: po.id,
    version,
    tax: doc.tax,
    total: doc.total,
  });
  return { purchaseOrderId: po.id, status: po.status };
}
export function drafts(r) {
  r.patch("/drafts/:id", async (req, res) => {
    const key = id.parse(req.params.id),
      ctx = req.ctx;
    const { version, review } = rev.extend({ review: fields }).parse(req.body);
    const digest = checksum(Buffer.from(JSON.stringify(review)));
    res.ok(
      await once(
        ctx,
        "ocr.review",
        req.get("Idempotency-Key"),
        { key, version, digest },
        async (t) => {
          const row = await lock(ctx, t, key, version);
          const before = row.reviewed_json ?? row.extracted_json.candidates;
          const changes = Object.keys(review).filter(
            (k) => JSON.stringify(review[k]) !== JSON.stringify(before[k]),
          );
          const { issues } = await validate(
            t,
            ctx.store,
            review,
            await masters(t, ctx.store),
          );
          await query(
            "UPDATE ocr_drafts SET version=version+1,reviewed_by=$actor,reviewed_json=$value WHERE id=$key",
            { ...ctx, key, value: JSON.stringify(review) },
            t,
          );
          await record(
            ctx,
            t,
            "ocr",
            key,
            "review",
            { version },
            { version: version + 1, changes, digest },
          );
          return { issues, version: version + 1 };
        },
      ),
    );
  });
  r.post("/drafts/:id/confirm", async (req, res) => {
    const key = id.parse(req.params.id),
      ctx = req.ctx;
    const { version } = rev
      .extend({ acknowledged: z.literal(true) })
      .parse(req.body);
    res.ok(
      await once(
        ctx,
        "ocr.confirm",
        req.get("Idempotency-Key"),
        { key, version },
        (t) => confirm(ctx, t, key, version),
      ),
      201,
    );
  });
}
