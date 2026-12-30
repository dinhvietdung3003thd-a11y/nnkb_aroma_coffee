import { Queue, Worker } from "bullmq";
import { setTimeout as sleep } from "node:timers/promises";
import { unlink } from "node:fs/promises";
import { query, transaction } from "../modules/auth/repository.js";
import { processInvoice } from "../modules/ocr/extract.js";
const connection = {
  host: "redis",
  password: process.env.REDIS_PASSWORD,
  maxRetriesPerRequest: null,
};
const name = "aroma-ocr";
const queue = new Queue(name, {
  connection: {
    ...connection,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
  },
});
const worker = new Worker(name, (job) => processInvoice(job.data.id), {
  connection,
  concurrency: 1,
});
for (const emitter of [worker, queue])
  emitter.on("error", () => console.error("ocr.queue.offline"));
async function clean() {
  const rows = await query(
    "SELECT id,input_ref FROM ai_jobs WHERE type='OCR' AND expires_at<=UTC_TIMESTAMP() AND purged_at IS NULL LIMIT 20",
  );
  for (const row of rows) {
    await unlink("/invoices/" + row.input_ref).catch((e) => {
      if (e.code !== "ENOENT") throw e;
    });
    await transaction(async (t) => {
      await query(
        "UPDATE ai_jobs SET purged_at=UTC_TIMESTAMP(),status=IF(status IN ('RUNNING','QUEUED'),'CANCELLED',status),version=version+1 WHERE id=$id",
        row,
        t,
      );
      await query(
        "UPDATE ocr_drafts SET extracted_json=NULL,reviewed_json=NULL,status=IF(status='REVIEW','EXPIRED',status),version=version+1 WHERE job_id=$id",
        row,
        t,
      );
    });
  }
}
for (;;) {
  try {
    await clean();
    if (process.env.AI_OCR === "true") {
      await query(
        "UPDATE ai_jobs SET status=IF(attempts>=3,'FAILED','QUEUED'),version=version+1,error_code='TIMEOUT' WHERE type='OCR' AND status='RUNNING' AND available_at<UTC_TIMESTAMP()",
      );
      const rows = await query(
        "SELECT id FROM ai_jobs WHERE type='OCR' AND status='QUEUED' AND available_at<=UTC_TIMESTAMP() AND expires_at>UTC_TIMESTAMP() ORDER BY id LIMIT 50",
      );
      for (const row of rows)
        await queue.add("extract", row, {
          jobId: "invoice-" + row.id,
          priority: 100,
          removeOnComplete: true,
          removeOnFail: true,
        });
    }
  } catch {
    console.error("ocr.dispatch.failed");
  }
  await sleep(2000);
}
