import { recommendations } from "./recommend.js";
import { Router } from "express";
import { z } from "zod";
import { id, requireValue as check } from "../auth/validator.js";
import { query, one } from "../auth/repository.js";
import { staffAccess } from "../catalog/routes.js";
import { found } from "../catalog/service.js";
import { once } from "../catalog/bulk.js";
import { snapshot, createRun } from "./run.js";
import { enabled } from "../ai/provider.js";
const fields =
  "f.id,DATE_FORMAT(f.as_of_date,'%Y-%m-%d') asOf,f.model_version modelVersion,f.horizon,j.progress,j.status,j.attempts,j.error_code errorCode,f.created_at createdAt";
const source =
  " FROM forecast_runs f JOIN ai_jobs j ON j.id=f.job_id WHERE f.store_id=$store";
export async function latest(store) {
  return one(
    "SELECT " +
      fields +
      source +
      " AND j.status='SUCCEEDED' ORDER BY f.as_of_date DESC,f.id DESC LIMIT 1",
    { store },
  );
}
export function forecastRoutes(cfg) {
  const r = Router();
  r.use(staffAccess(cfg)("ai.forecast"), (_req, _res, next) => {
    check(enabled("FORECAST"), 404, "DISABLED", "Dự báo đang tắt");
    next();
  });
  r.post("/runs", async (req, res) => {
    const body = z
      .strictObject({ horizon: z.union([z.literal(7), z.literal(14)]) })
      .parse(req.body);
    const prepared = await snapshot(req.ctx.store, body.horizon);
    res.ok(
      await once(
        req.ctx,
        "forecast.run",
        req.get("Idempotency-Key"),
        body,
        async (t) => {
          await one(
            "SELECT id FROM stores WHERE id=$store FOR UPDATE",
            req.ctx,
            t,
          );
          const count = await one(
            "SELECT COUNT(*) n FROM ai_jobs WHERE type='FORECAST' AND store_id=$store AND created_at>=UTC_TIMESTAMP()-INTERVAL 1 DAY",
            req.ctx,
            t,
          );
          check(
            Number(count.n) < 24,
            429,
            "QUOTA",
            "Đã đạt giới hạn 24 lần chạy trong ngày",
          );
          return createRun(t, req.ctx, prepared);
        },
      ),
      202,
    );
  });
  r.get("/runs", async (req, res) =>
    res.ok(
      await query(
        "SELECT " + fields + source + " ORDER BY f.id DESC LIMIT 30",
        req.ctx,
      ),
    ),
  );
  r.get("/runs/:id", async (req, res) => {
    const b = { ...req.ctx, id: id.parse(req.params.id) };
    const row = await one(
      "SELECT " +
        fields +
        ",f.dataset_ref datasetRef,f.dataset_json history,f.metrics_json metrics,f.data_quality_json warnings" +
        source +
        " AND f.id=$id",
      b,
    );
    found(row);
    const values = await query(
      "SELECT variant_id variantId,DATE_FORMAT(target_date,'%Y-%m-%d') date,prediction qty FROM forecast_values WHERE store_id=$store AND run_id=$id ORDER BY variant_id,target_date",
      b,
    );
    const names = new Map(
      (
        await query(
          "SELECT v.id,CONCAT(p.name,' · ',v.label) label FROM product_variants v JOIN products p ON p.id=v.product_id WHERE v.store_id=$store",
          b,
        )
      ).map((r) => [r.id, r.label]),
    );
    const { history, ...result } = row;
    res.ok({
      ...result,
      development: process.env.NODE_ENV === "development",
      series: history.map(({ variantId, history }) => ({
        variantId,
        label: names.get(variantId),
        actual: history.slice(-28),
        predicted: values.filter((v) => v.variantId === variantId),
      })),
    });
  });
  r.get("/recommendations", staffAccess(cfg)("stock.read"), async (req, res) =>
    res.ok(await recommendations(req.ctx.store, req.query)),
  );
  return r;
}
