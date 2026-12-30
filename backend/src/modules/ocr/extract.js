import { z } from "zod";
import { one, query, transaction, permissions } from "../auth/repository.js";
const short = z.string().max(512),
  n = z.number().int().nonnegative().safe(),
  confidence = z.number().min(-1).max(100);
const extracted = z.strictObject({
  modelVersion: z.literal("tesseract-v1"),
  pages: z
    .array(z.strictObject({ width: n, height: n, angle: z.number().int() }))
    .min(1)
    .max(10),
  lines: z
    .array(
      z.strictObject({
        text: short,
        page: n,
        box: z.array(n).length(4),
        confidence,
      }),
    )
    .max(1000),
  candidates: z.strictObject({
    supplierName: short.nullable(),
    invoiceNumber: short.nullable(),
    invoiceDate: z.iso.date().nullable(),
    currency: z.literal("VND"),
    subtotal: n.nullable(),
    tax: n.nullable(),
    total: n.nullable(),
    warnings: z.array(short),
    rows: z
      .array(
        z.strictObject({
          rawText: short,
          lineIndex: n,
          ingredientCandidateId: z.null(),
          description: short,
          quantity: short,
          unit: short,
          unitPriceVnd: n,
          amountVnd: n,
          confidence,
        }),
      )
      .max(200),
  }),
});
export async function service(job, page) {
  const { AI_SERVICE_TOKEN, AI_SERVICE_URL } = process.env;
  if (!AI_SERVICE_TOKEN) throw Error("CONFIG");
  const res = await fetch(
    new URL(page ? "/v1/ocr/page" : "/v1/ocr/extract", AI_SERVICE_URL),
    {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(page ? 15000 : 220000),
      headers: {
        authorization: "Bearer " + AI_SERVICE_TOKEN,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        jobId: job.input_ref,
        sha256: job.sha256,
        language: job.options_json.language,
        page,
      }),
    },
  );
  if (!res.ok)
    throw Error(
      [409, 413, 422].includes(res.status)
        ? "INVALID_DOCUMENT"
        : "OCR_UNAVAILABLE",
    );
  return page
    ? Buffer.from(await res.arrayBuffer())
    : extracted.parse(await res.json());
}
export async function processInvoice(id, run = service) {
  const job = await transaction(async (t) => {
    const row = await one(
      "SELECT * FROM ai_jobs WHERE id=$id AND type='OCR' AND status='QUEUED' AND available_at<=UTC_TIMESTAMP() AND expires_at>UTC_TIMESTAMP() FOR UPDATE",
      { id },
      t,
    );
    if (!row) return;
    if (!(await permissions(row.user_id, t)).includes("ai.ocr")) {
      await query(
        "UPDATE ai_jobs SET status='CANCELLED',version=version+1 WHERE id=$id",
        { id },
        t,
      );
      return;
    }
    await query(
      "UPDATE ai_jobs SET status='RUNNING',attempts=attempts+1,progress=20,version=version+1,available_at=UTC_TIMESTAMP()+INTERVAL 5 MINUTE WHERE id=$id",
      { id },
      t,
    );
    return row;
  });
  if (!job) return;
  const bind = { store: job.store_id, id, attempt: job.attempts + 1 };
  const match = " WHERE id=$id AND status='RUNNING' AND attempts=$attempt";
  try {
    const result = await run(job);
    await transaction(async (t) => {
      if (
        !(await one("SELECT id FROM ai_jobs" + match + " FOR UPDATE", bind, t))
      )
        return;
      await query(
        "INSERT INTO ocr_drafts(store_id,job_id,extracted_json) VALUES($store,$id,$value)",
        { ...bind, value: JSON.stringify(result) },
        t,
      );
      await query(
        "UPDATE ai_jobs SET progress=100,status='SUCCEEDED',error_code=NULL,model_version=$model,version=version+1" +
          match,
        { ...bind, model: result.modelVersion },
        t,
      );
    });
  } catch (error) {
    const invalid = error.message === "INVALID_DOCUMENT";
    await query(
      "UPDATE ai_jobs SET status=$status,error_code=$code,version=version+1,available_at=TIMESTAMPADD(SECOND,$delay,UTC_TIMESTAMP())" +
        match,
      {
        ...bind,
        status: invalid || bind.attempt >= 3 ? "FAILED" : "QUEUED",
        code: invalid ? "INVALID_DOCUMENT" : "OCR_UNAVAILABLE",
        delay: 2 ** bind.attempt,
      },
    );
  }
}
