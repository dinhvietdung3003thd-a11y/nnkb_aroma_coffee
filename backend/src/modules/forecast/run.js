import { randomUUID } from "node:crypto";
import { z } from "zod";
import { transaction, query, one, permissions } from "../auth/repository.js";
import { lastId } from "../orders/events.js";
import { record } from "../catalog/service.js";
import { checksum } from "../catalog/files.js";
import { dataset, day, today } from "./data.js";
import { enqueue } from "../notifications/dispatch.js";
const model = "weekly-v1";
export async function snapshot(store, horizon) {
  const asOf = day(today(), -1);

  const minimum = z.coerce
    .number()
    .int()
    .min(56)
    .max(180)
    .parse(process.env.FORECAST_MIN_HISTORY_DAYS || 56);
  const data = await dataset(store, asOf, Math.max(112, minimum + 42));
  const payload = JSON.stringify(data);
  return {
    payload,
    asOf,
    horizon,
    model,
    ref: checksum(Buffer.from(payload)),
    size: Buffer.byteLength(payload),
    options: JSON.stringify({ minimum }),
  };
}
export async function createRun(t, ctx, prepared, schedule = null) {
  const b = { ...ctx, ...prepared, uuid: randomUUID(), schedule };
  await query(
    "INSERT INTO ai_jobs(store_id,user_id,type,input_ref,sha256,size_bytes,media_type,options_json,expires_at) VALUES($store,$actor,'FORECAST',$uuid,$ref,$size,'application/json',$options,UTC_TIMESTAMP()+INTERVAL 1 DAY)",
    b,
    t,
  );
  b.job = await lastId(t);
  await query(
    "INSERT INTO forecast_runs(store_id,job_id,as_of_date,horizon,model_version,dataset_ref,dataset_json,schedule_key) VALUES($store,$job,$asOf,$horizon,$model,$ref,$payload,$schedule)",
    b,
    t,
  );
  const id = await lastId(t);
  await record(ctx, t, "forecast", id, "request", null, {
    asOf: b.asOf,
    horizon: b.horizon,
    model,
    schedule,
  });
  return { id };
}
const scores = z.strictObject({
  mae: z.number().nonnegative(),
  rmse: z.number().nonnegative(),
  wape: z.number().nonnegative().nullable(),
  n: z.number().int().positive(),
});
async function predict(run, item) {
  const body = {
    modelVersion: run.model_version,
    asOf: run.asOf,
    horizon: run.horizon,
    minimum: run.options.minimum,
    history: item.history.map((x) => x.qty),
  };
  const token = process.env.AI_SERVICE_TOKEN;
  if (!token) throw Error("AI configuration");
  const response = await fetch(
    new URL("/v1/forecast/predict", process.env.AI_SERVICE_URL),
    {
      method: "POST",
      headers: {
        authorization: "Bearer " + token,
        "content-type": "application/json",
      },
      redirect: "error",
      signal: AbortSignal.timeout(30000),
      body: JSON.stringify(body),
    },
  );
  if (!response.ok) throw Error("Prediction failed");
  const { predictedQty, ...summary } = z
    .strictObject({
      modelVersion: z.literal(model),
      trainedUntil: z.literal(run.asOf),
      selected: z.enum(["last", "mean7", "weekly", "forest", "holtWinters"]),
      observations: z.number().int().nonnegative(),
      warnings: z.array(z.string().max(48)),
      comparison: z.record(
        z.string(),
        z.strictObject({
          folds: z.array(z.number().int()),
          scores: scores.nullable(),
        }),
      ),
      predictedQty: z
        .array(z.number().nonnegative())
        .length(body.history.some((q) => q !== null) ? run.horizon : 0),
    })
    .parse(await response.json());
  return { variantId: item.variantId, summary, predictedQty };
}
export async function execute(id) {
  const run = await transaction(async (t) => {
    const row = await one(
      "SELECT f.*,DATE_FORMAT(f.as_of_date,'%Y-%m-%d') asOf,j.user_id actor,j.attempts,j.options_json options FROM forecast_runs f JOIN ai_jobs j ON j.id=f.job_id WHERE j.id=$id AND j.status='QUEUED' AND j.available_at<=UTC_TIMESTAMP() FOR UPDATE",
      { id },
      t,
    );
    if (!row) return;
    if (!(await permissions(row.actor, t)).includes("ai.forecast")) {
      await query(
        "UPDATE ai_jobs SET status='CANCELLED' WHERE id=$id",
        { id },
        t,
      );
      return;
    }
    await query(
      "UPDATE ai_jobs SET status='RUNNING',progress=5,attempts=attempts+1,available_at=UTC_TIMESTAMP()+INTERVAL 10 MINUTE WHERE id=$id",
      { id },
      t,
    );
    return row;
  });
  if (!run) return;
  const b = {
    id,
    store: run.store_id,
    run: run.id,
    attempt: run.attempts + 1,
    model,
  };
  const match = " WHERE id=$id AND attempts=$attempt AND status='RUNNING'";
  try {
    const results = [];
    for (const item of run.dataset_json) {
      results.push(await predict(run, item));
      if (results.length % 10 === 0)
        await query(
          "UPDATE ai_jobs SET available_at=UTC_TIMESTAMP()+INTERVAL 10 MINUTE,progress=$progress" +
            match,
          {
            ...b,
            progress: Math.floor(
              (90 * results.length) / run.dataset_json.length,
            ),
          },
        );
    }
    await transaction(async (t) => {
      if (!(await one("SELECT id FROM ai_jobs" + match + " FOR UPDATE", b, t)))
        return;
      const metrics = {},
        warnings = new Set();
      for (const r of results) {
        metrics[r.variantId] = r.summary;
        for (const w of r.summary.warnings) warnings.add(w);
        if (!r.predictedQty.length) continue;
        const values = r.predictedQty.map((n, i) => ({
          target: day(run.asOf, i + 1),
          qty: n,
        }));
        await query(
          "INSERT INTO forecast_values(store_id,run_id,variant_id,target_date,prediction) SELECT $store,$run,$variant,target,qty FROM JSON_TABLE($values,'$[*]' COLUMNS(target DATE PATH '$.target',qty DECIMAL(18,3) PATH '$.qty')) AS forecast_data",
          { ...b, variant: r.variantId, values: JSON.stringify(values) },
          t,
        );
      }
      await query(
        "UPDATE forecast_runs SET metrics_json=$metrics,data_quality_json=$warnings WHERE id=$run AND metrics_json IS NULL",
        {
          ...b,
          metrics: JSON.stringify(metrics),
          warnings: JSON.stringify([...warnings]),
        },
        t,
      );
      await query(
        "UPDATE ai_jobs SET status='SUCCEEDED',progress=100,model_version=$model,error_code=NULL" +
          match,
        b,
        t,
      );
      await enqueue(t, b.store, "forecast.ready", b.run, "forecast");
    });
  } catch {
    await query(
      "UPDATE ai_jobs SET status=IF(attempts>=3,'FAILED','QUEUED'),available_at=UTC_TIMESTAMP()+INTERVAL 10 SECOND,error_code='FORECAST_FAILED'" +
        match,
      b,
    );
  }
}
