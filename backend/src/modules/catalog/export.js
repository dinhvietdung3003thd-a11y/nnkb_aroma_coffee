import { prepareReport } from "../reports/export.js";
import { z } from "zod";
import { one, query, transaction, permissions } from "../auth/repository.js";
import { id, requireValue as check } from "../auth/validator.js";
import { filters } from "./validator.js";
import { found, search, productFields, dto } from "./service.js";
import { encode, mime } from "./formats.js";
import { storeFile, readStored } from "./files.js";
const format = z.enum(["xlsx", "csv", "json", "xml"]);
const schema = z.discriminatedUnion("scope", [
  z.strictObject({
    format,
    scope: z.literal("selected"),
    ids: z
      .array(id)
      .min(1)
      .max(5000)
      .refine((a) => new Set(a).size === a.length),
  }),
  z.strictObject({ format, scope: z.literal("all") }),
  z.strictObject({ format, scope: z.literal("filtered"), filters }),
]);
async function collect(store, args, limit) {
  if (args.scope === "selected") {
    const bind = { store };
    const keys = args.ids.map((v, i) => {
      bind["k" + i] = v;
      return "$k" + i;
    });
    const rows = await query(
      "SELECT " +
        productFields +
        " FROM products WHERE store_id=$store AND deleted_at IS NULL AND id IN (" +
        keys.join(",") +
        ") ORDER BY id",
      bind,
    );
    found(rows.length === args.ids.length);
    return { data: rows.map(dto), meta: { total: rows.length } };
  }
  return search(store, {
    ...(args.filters || filters.parse({})),
    page: 1,
    limit,
  });
}
function download(res, format, buffer) {
  res
    .set("Cache-Control", "private, no-store")
    .attachment("aroma-products." + format)
    .type(mime[format])
    .send(buffer);
}
export function installExport(router, access) {
  const allow = access("product.export");
  async function start(req, res) {
    let body = req.body;
    if (req.method === "GET") {
      const { format, scope, ...filters } = req.query;
      body =
        scope === "filtered"
          ? { format, scope, filters }
          : { format, scope, ...filters };
    }
    const args = schema.parse(body);
    const { store, actor } = req.ctx;
    const result = await collect(store, args, 501);
    if (result.meta.total <= 500)
      return download(res, args.format, await encode(args.format, result.data));
    const job = await transaction(async (t) => {
      await query(
        "INSERT INTO export_jobs(store_id,actor_id,request_json) VALUES($store,$actor,$args)",
        { store, actor, args: JSON.stringify(args) },
        t,
      );
      return one("SELECT CAST(LAST_INSERT_ID() AS CHAR) jobId", {}, t);
    });
    res.ok(job, 202);
  }
  router.get("/products/export", allow, start);
  router.post("/products/export", allow, start);
  router.get("/jobs/:id/result", allow, async (req, res) => {
    const job = await one(
      "SELECT j.status,j.request_json args,f.storage_key FROM export_jobs j LEFT JOIN files f ON f.id=j.file_id WHERE j.id=$id AND j.actor_id=$actor AND j.store_id=$store AND j.created_at>UTC_TIMESTAMP()-INTERVAL 1 DAY",
      {
        id: id.parse(req.params.id),
        store: req.ctx.store,
        actor: req.ctx.actor,
      },
    );
    found(job && !job.args.kind);
    check(job.status !== "FAILED", 503, "EXPORT_FAILED", "Không thể xuất tệp");
    if (job.status !== "SUCCEEDED") return res.ok({ status: job.status }, 202);
    download(res, job.args.format, await readStored(job.storage_key));
  });
}
export async function processExport() {
  const job = await transaction(async (t) => {
    const row = await one(
      "SELECT id,actor_id actor,store_id store,request_json args,attempts FROM export_jobs WHERE status='QUEUED' OR (status='RUNNING' AND lease_until<UTC_TIMESTAMP()) ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED",
      {},
      t,
    );
    if (!row) return;
    await query(
      "UPDATE export_jobs SET status='RUNNING',attempts=attempts+1,lease_until=UTC_TIMESTAMP()+INTERVAL 5 MINUTE WHERE id=$id",
      row,
      t,
    );
    return row;
  });
  if (!job) return;
  const { store, actor, id } = job;
  const attempts = job.attempts + 1;
  try {
    found(
      await one(
        "SELECT id FROM users WHERE id=$actor AND store_id=$store AND status='ACTIVE'",
        { actor, store },
      ),
    );
    const grants = await permissions(actor);
    let buffer;
    const args = job.args;
    if (args.kind) {
      found(grants.includes("report.read") && grants.includes("report.export"));
      buffer = await prepareReport(job);
    } else {
      found(grants.includes("product.export"));
      const { data, meta } = await collect(store, schema.parse(args), 50001);
      check(meta.total <= 50000, 413, "EXPORT_SIZE", "Tập quá lớn");
      buffer = await encode(args.format, data);
    }
    await storeFile(
      job,
      buffer,
      "EXPORT",
      mime[args.format],
      async (file, t) => {
        await query(
          "UPDATE export_jobs SET file_id=$file,status='SUCCEEDED' WHERE id=$id AND attempts=$attempts",
          { id, file: file.id, attempts },
          t,
        );
      },
    );
  } catch {
    await query(
      "UPDATE export_jobs SET status=IF(attempts>=3,'FAILED','QUEUED') WHERE id=$id AND attempts=$attempts",
      { id, attempts },
    );
  }
}
