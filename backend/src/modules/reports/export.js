import { z } from "zod";
import { stringify } from "csv-stringify/sync";
import writeXlsx from "write-excel-file/node";
import { id, requireValue as check } from "../auth/validator.js";
import { one, query } from "../auth/repository.js";
import { found, record } from "../catalog/service.js";
import { once } from "../catalog/bulk.js";
import { mime } from "../catalog/formats.js";
import { readStored } from "../catalog/files.js";
import { lastId } from "../orders/events.js";
import { filters } from "./sales.js";
import { kinds, report } from "./metrics.js";
export const exportInput = z.strictObject({
  kind: kinds,
  format: z.enum(["xlsx", "csv"]),
  filters,
});
export async function sheet(format, { data, meta }) {
  check(
    data.length <= 50000,
    413,
    "EXPORT_SIZE",
    "Thu hẹp khoảng ngày để xuất tối đa 50.000 dòng",
  );
  const keys = Object.keys(data[0] ?? {});
  const context = [
    "from",
    "to",
    "timezone",
    "area",
    "method",
    "generatedAt",
    "policy",
  ];
  const matrix = [
    [...context, ...keys],
    ...data.map((row) => [
      ...context.map((k) => meta[k] ?? ""),
      ...keys.map((k) => row[k] ?? ""),
    ]),
  ];
  if (format === "csv")
    return Buffer.from(stringify(matrix, { bom: true, escape_formulas: true }));
  return writeXlsx(
    matrix.map((row, i) =>
      row.map((value) => ({
        value,
        type: typeof value === "number" ? Number : String,
        fontWeight: i ? "normal" : "bold",
      })),
    ),
  ).toBuffer();
}
export async function prepareReport(job) {
  const { kind, format, filters } = exportInput.parse(job.args);
  return sheet(format, await report(job.store, kind, filters, true));
}
export function installReports(r, access) {
  const allow = access("report.export");
  function scope(c) {
    check(
      c.user.permissions.includes("report.read"),
      403,
      "FORBIDDEN",
      "Cần quyền đọc báo cáo",
    );
  }
  r.post("/reports/export", allow, async (req, res) => {
    scope(req.ctx);
    const args = exportInput.parse(req.body);
    const job = await once(
      req.ctx,
      "reports.export",
      req.get("Idempotency-Key"),
      args,
      async (t) => {
        await query(
          "INSERT INTO export_jobs(store_id,actor_id,request_json) VALUES($store,$actor,$args)",
          { ...req.ctx, args: JSON.stringify(args) },
          t,
        );
        const jobId = await lastId(t);
        await record(req.ctx, t, "report", jobId, "export", null, args);
        return { jobId };
      },
    );
    res.ok(job, 202);
  });
  r.get("/reports/export/:id", allow, async (req, res) => {
    scope(req.ctx);
    const job = await one(
      "SELECT j.status,j.request_json args,f.storage_key FROM export_jobs j LEFT JOIN files f ON f.id=j.file_id AND f.purpose='EXPORT' AND f.store_id=j.store_id AND f.status='ACTIVE' WHERE j.id=$key AND j.actor_id=$actor AND j.store_id=$store AND j.created_at>UTC_TIMESTAMP()-INTERVAL 1 DAY",
      { ...req.ctx, key: id.parse(req.params.id) },
    );
    found(job?.args.kind);
    check(
      job.status !== "FAILED",
      503,
      "EXPORT_FAILED",
      "Không thể xuất báo cáo",
    );
    if (job.status !== "SUCCEEDED") return res.ok({ status: job.status }, 202);
    found(job.storage_key);
    const { kind, format } = exportInput.parse(job.args);
    res
      .attachment("aroma-" + kind + "." + format)
      .type(mime[format])
      .send(await readStored(job.storage_key));
  });
}
