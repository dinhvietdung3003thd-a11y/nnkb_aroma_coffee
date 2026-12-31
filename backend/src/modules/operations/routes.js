import { Router } from "express";
import { z } from "zod";
import { randomUUID } from "node:crypto";
import { staffAccess } from "../catalog/routes.js";
import { conflict, found, record } from "../catalog/service.js";
import { once } from "../catalog/bulk.js";
import { one, query, transaction } from "../auth/repository.js";
import { requireValue as check } from "../auth/validator.js";
import { enabled, connect, alias } from "../search/index.js";
import { lastId } from "../orders/events.js";

async function checkout(store, t) {
  const row = await one(
    "SELECT id,version,value_json policy FROM system_settings WHERE store_id=$store AND `key`='checkout'" +
      (t ? " FOR UPDATE" : ""),
    { store },
    t,
  );
  found(row);
  return {
    id: row.id,
    version: row.version,
    prepay: row.policy.prepay === true,
  };
}
async function searchState() {
  if (!enabled) return "OFF";
  let es;
  try {
    es = connect();
    return (await es.indices.existsAlias({ name: alias }))
      ? "READY"
      : "NO_INDEX";
  } catch {
    return "UNAVAILABLE";
  } finally {
    await es?.close();
  }
}
async function aiState() {
  if (
    !["CHAT", "FORECAST", "OCR", "BUSINESS", "NL_SEARCH"].some(
      (x) => process.env["AI_" + x] === "true",
    )
  )
    return "OFF";
  try {
    const r = await fetch(new URL("/readyz", process.env.AI_SERVICE_URL), {
      signal: AbortSignal.timeout(2500),
      redirect: "error",
    });
    return r.ok ? "READY" : "UNAVAILABLE";
  } catch {
    return "UNAVAILABLE";
  }
}
export function opsRoutes(cfg) {
  const r = Router(),
    manage = staffAccess(cfg)("settings.manage");
  r.get("/settings", manage, async (req, res) =>
    res.ok(await checkout(req.ctx.store)),
  );
  r.patch("/settings", manage, async (req, res) => {
    const d = z
      .strictObject({
        version: z.number().int().positive(),
        prepay: z.boolean(),
      })
      .parse(req.body);
    res.ok(
      await transaction(async (t) => {
        const current = await checkout(req.ctx.store, t);
        conflict(current.version === d.version);
        await query(
          "UPDATE system_settings SET value_json=JSON_SET(value_json,'$.prepay',CAST($prepay AS JSON)),version=version+1 WHERE id=$id",
          { id: current.id, prepay: JSON.stringify(d.prepay) },
          t,
        );
        const after = await checkout(req.ctx.store, t);
        await record(
          req.ctx,
          t,
          "checkout",
          current.id,
          "configure",
          current,
          after,
        );
        return after;
      }),
    );
  });
  r.get("/admin/health", manage, async (req, res) => {
    const [db, search, ai] = await Promise.all([
      one(
        "SELECT (SELECT updated_at FROM system_settings WHERE store_id=$store AND `key`='backup.lastSuccess') backupAt, COUNT(IF(status='DLQ',1,NULL)) failed, COUNT(IF(status IN ('PENDING','QUEUED'),1,NULL)) pending FROM outbox_events WHERE store_id=$store",
        req.ctx,
      ),
      searchState(),
      aiState(),
    ]);
    res.ok({ ...db, search, ai, database: "READY" });
  });
  r.get("/admin/jobs", manage, async (req, res) =>
    res.ok(
      await query(
        `
 SELECT 'REINDEX' type,id,status,attempts,updated_at updatedAt FROM outbox_events WHERE store_id=$store AND event_type='search.reindex'
 UNION ALL SELECT type,id,status,attempts,updated_at FROM ai_jobs WHERE store_id=$store
 UNION ALL SELECT 'EXPORT',id,status,attempts,updated_at FROM export_jobs WHERE store_id=$store
 ORDER BY updatedAt DESC,id DESC LIMIT 30`,
        req.ctx,
      ),
    ),
  );
  r.post("/admin/search/reindex", manage, async (req, res) => {
    check(enabled, 503, "DISABLED", "Chưa bật Elasticsearch");
    const body = z.strictObject({}).parse(req.body);
    const result = await once(
      req.ctx,
      "search.reindex",
      req.get("Idempotency-Key"),
      body,
      async (t) => {
        const { store, actor } = req.ctx;
        await one(
          "SELECT id FROM stores WHERE id=$store FOR UPDATE",
          { store },
          t,
        );
        conflict(
          !(await one(
            "SELECT id FROM outbox_events WHERE store_id=$store AND event_type='search.reindex' AND (status IN ('PENDING','QUEUED') OR created_at>UTC_TIMESTAMP()-INTERVAL 1 MINUTE) LIMIT 1 FOR UPDATE",
            { store },
            t,
          )),
        );
        await query(
          "INSERT INTO outbox_events(store_id,event_id,aggregate_type,aggregate_id,version,event_type,payload_json) VALUES($store,$event,'search',$actor,1,'search.reindex',JSON_OBJECT())",
          { store, actor, event: randomUUID() },
          t,
        );
        const id = await lastId(t);
        await record(req.ctx, t, "search", id, "reindex", null, {
          status: "PENDING",
        });
        return { id, status: "PENDING" };
      },
    );
    res.ok(result, 202);
  });
  return r;
}
