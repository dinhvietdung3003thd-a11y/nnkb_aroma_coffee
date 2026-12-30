import { installReports } from "./export.js";
import { Router } from "express";
import { z } from "zod";
import { staffAccess } from "../catalog/routes.js";
import { id } from "../auth/validator.js";
import { once } from "../catalog/bulk.js";
import { query, one } from "../auth/repository.js";
import { found, conflict, record } from "../catalog/service.js";
import { lastId } from "../orders/events.js";
import { dashboard, report } from "./metrics.js";
import { range } from "./sales.js";
const version = z.number().int().positive();
const expense = z.strictObject({
  category: z.string().trim().min(1).max(100),
  amount: z.number().int().positive(),
  occurredAt: z.iso.datetime(),
  note: z.string().trim().min(2).max(500),
});
async function change(t, c, key, data, approve) {
  const bind = {
    store: c.store,
    actor: c.actor,
    key,
    ...data,
    occurred: data.occurredAt ? new Date(data.occurredAt) : null,
  };
  let before = null;
  if (key) {
    before = await one(
      "SELECT version,approval_status status FROM expenses WHERE id=$key AND store_id=$store FOR UPDATE",
      bind,
      t,
    );
    found(before);
    conflict(before.version === data.version && before.status === "PENDING");
  }
  const fields =
    "category=$category,amount_vnd=$amount,occurred_at=$occurred,note=$note";
  if (approve)
    await query(
      "UPDATE expenses SET approved_by=$actor,approval_status='APPROVED',version=version+1 WHERE id=$key",
      bind,
      t,
    );
  else if (key)
    await query(
      "UPDATE expenses SET version=version+1," + fields + " WHERE id=$key",
      bind,
      t,
    );
  else {
    await query(
      "INSERT INTO expenses SET store_id=$store,created_by=$actor," + fields,
      bind,
      t,
    );
    key = await lastId(t);
  }
  await record(
    c,
    t,
    "expense",
    key,
    approve ? "approve" : "save",
    before,
    data,
  );
  return { id: key };
}
export function reportRoutes(cfg) {
  const r = Router(),
    access = staffAccess(cfg),
    read = access("report.read");
  installReports(r, access);
  r.get("/dashboard", read, async (req, res) =>
    res.ok(await dashboard(req.ctx.store, req.query)),
  );
  r.get("/reports/:kind", read, async (req, res) => {
    const { data, meta } = await report(
      req.ctx.store,
      req.params.kind,
      req.query,
    );
    res.ok(data, 200, meta);
  });
  r.get("/expenses", read, async (req, res) => {
    const b = range(req.ctx.store, req.query);
    res.ok(
      await query(
        "SELECT id,version,category,amount_vnd amount,occurred_at occurredAt,note,approval_status status FROM expenses WHERE store_id=$store AND occurred_at>=$start AND occurred_at<$end ORDER BY occurred_at DESC,id DESC LIMIT $limit OFFSET $offset",
        b,
      ),
    );
  });
  for (const [method, path, schema] of [
    ["post", "/expenses", expense],
    ["patch", "/expenses/:id", expense.extend({ version })],
    ["post", "/expenses/:id/approve", z.strictObject({ version })],
  ]) {
    r[method](path, read, async (req, res) => {
      const key = req.params.id ? id.parse(req.params.id) : null,
        data = schema.parse(req.body);
      res.ok(
        await once(
          req.ctx,
          path,
          req.get("Idempotency-Key"),
          { key, data },
          (t) => change(t, req.ctx, key, data, path.endsWith("approve")),
        ),
      );
    });
  }
  return r;
}
