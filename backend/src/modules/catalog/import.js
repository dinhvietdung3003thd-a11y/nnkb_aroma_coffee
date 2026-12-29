import { z } from "zod";
import { id, requireValue as check } from "../auth/validator.js";
import { one, query } from "../auth/repository.js";
import { receive, storeFile, checksum, readStored } from "./files.js";
import { once } from "./bulk.js";
import { product } from "./validator.js";
import { conflict, found, save } from "./service.js";
import { encode, decode, mime } from "./formats.js";
const options = z.strictObject({
  format: z.enum(["csv", "json", "xml", "xlsx"]),
  mode: z.enum(["CREATE", "UPSERT"]).default("CREATE"),
});
function requireImport(ctx, mode) {
  const can = (p) => ctx.user.permissions.includes("product." + p);
  check(
    can("create") && (mode === "CREATE" || can("update")),
    403,
    "FORBIDDEN",
    "Không đủ quyền nhập",
  );
}
async function validate(ctx, rows, mode, t) {
  requireImport(ctx, mode);
  const valid = [],
    errors = [],
    seen = new Set();
  const categories = new Map(
    (
      await query(
        "SELECT id,status FROM categories WHERE store_id=$store AND deleted_at IS NULL",
        { store: ctx.store },
        t,
      )
    ).map((c) => [c.id, c.status]),
  );
  for (const [index, r] of rows.entries()) {
    const error = (field, code) => errors.push({ row: index + 2, field, code });
    const result = product.safeParse({
      code: r.Code,
      productName: r.ProductName,
      pathImage: r.PathImage || null,
      productType: String(r.ProductType),
      quantity: String(r.Quantity || "0"),
      unit: r.Unit,
      price: /^\d+$/.test(String(r.Price)) ? Number(r.Price) : null,
      description: r.Description ?? "",
      trackingMode: r.TrackingMode,
      status: r.Status || "DRAFT",
    });
    if (!result.success) {
      for (const issue of result.error.issues) error(issue.path[0], issue.code);
      continue;
    }
    const data = result.data;
    if (seen.has(data.code)) {
      error("Code", "DUPLICATE");
      continue;
    }
    seen.add(data.code);
    if (
      !categories.has(data.productType) ||
      (data.status === "ACTIVE" &&
        categories.get(data.productType) !== "ACTIVE")
    ) {
      error("ProductType", "INVALID_CATEGORY");
      continue;
    }
    if (
      data.pathImage &&
      !(await one(
        "SELECT id FROM files WHERE store_id=$store AND storage_key=$key AND status='ACTIVE' AND purpose='MENU'",
        { store: ctx.store, key: data.pathImage },
        t,
      ))
    ) {
      error("PathImage", "INVALID_FILE");
      continue;
    }
    const old = await one(
      "SELECT id,version,deleted_at FROM products WHERE store_id=$store AND code=$code",
      { store: ctx.store, code: data.code },
      t,
    );
    if (old && (mode === "CREATE" || old.deleted_at)) {
      error("Code", "DUPLICATE");
      continue;
    }
    if (old && Number(r.Version) !== old.version) {
      error("Version", "CONFLICT");
      continue;
    }
    if (old) {
      delete data.tags;
      delete data.allergens;
    }
    valid.push({
      id: old?.id ?? null,
      data: { ...data, version: old?.version },
    });
  }
  return {
    valid,
    stats: {
      rows: rows.length,
      validRows: valid.length,
      errors,
      commitAllowed: !errors.length,
    },
  };
}
export function installImport(router, access) {
  const permission = access("product.import");
  router.get("/products/import/template", permission, async (req, res) => {
    const { format } = options.parse(req.query);
    res
      .type(mime[format])
      .attachment("aroma-template." + format)
      .send(await encode(format, []));
  });
  router.post(
    "/products/import/preview",
    permission,
    receive,
    async (req, res) => {
      const { format, mode } = options.parse(req.body);
      const { store, actor } = req.ctx;
      const buffer = req.file.buffer;
      const rows = await decode(format, buffer);
      const { stats } = await validate(req.ctx, rows, mode);
      const job = await storeFile(
        req.ctx,
        buffer,
        "IMPORT",
        mime[format],
        async (file, t) => {
          await query(
            "INSERT INTO import_jobs(store_id,actor_id,file_id,format,mode,status,validation_json,checksum) VALUES($store,$actor,$file,$format,$mode,$status,$stats,$hash)",
            {
              store,
              actor,
              file: file.id,
              format: format.toUpperCase(),
              mode,
              status: stats.commitAllowed ? "VALID" : "INVALID",
              stats: JSON.stringify(stats),
              hash: checksum(buffer),
            },
            t,
          );
          return one("SELECT CAST(LAST_INSERT_ID() AS CHAR) jobId", {}, t);
        },
      );
      res.ok({ ...job, ...stats });
    },
  );
  async function get(req, t) {
    const job = await one(
      "SELECT j.id,j.format,j.mode,j.status,j.checksum,j.validation_json stats,f.storage_key FROM import_jobs j JOIN files f ON j.file_id=f.id WHERE j.id=$job AND j.actor_id=$actor AND j.store_id=$store" +
        (t ? " FOR UPDATE" : ""),
      {
        job: id.parse(req.params.id),
        actor: req.ctx.actor,
        store: req.ctx.store,
      },
      t,
    );
    found(job);
    return job;
  }
  router.get("/products/import/:id", permission, async (req, res) => {
    const job = await get(req);
    res.ok({
      ...job.stats,
      jobId: job.id,
      status: job.status,
      commitAllowed: job.status === "VALID",
    });
  });
  router.post("/products/import/:id/commit", permission, async (req, res) => {
    const job = await get(req);
    const buffer = await readStored(job.storage_key);
    conflict(checksum(buffer) === job.checksum);
    const rows = await decode(job.format.toLowerCase(), buffer);
    res.ok(
      await once(
        req.ctx,
        "product.import",
        req.get("Idempotency-Key"),
        { job: job.id },
        async (t) => {
          const locked = await get(req, t);
          if (locked.status === "COMMITTED")
            return { jobId: job.id, committed: rows.length };
          conflict(locked.status === "VALID");
          const { stats, valid } = await validate(req.ctx, rows, job.mode, t);
          conflict(stats.commitAllowed);
          for (const item of valid.sort((a, b) =>
            a.data.code.localeCompare(b.data.code),
          ))
            await save(req.ctx, t, "product", item.id, item.data);
          await query(
            "UPDATE import_jobs SET status='COMMITTED',committed_at=UTC_TIMESTAMP() WHERE id=$id",
            { id: job.id },
            t,
          );
          return { jobId: job.id, committed: rows.length };
        },
      ),
    );
  });
}
