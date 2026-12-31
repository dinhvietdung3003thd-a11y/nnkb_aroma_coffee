import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { one, query } from "../src/modules/auth/repository.js";
import { savePO, advance } from "../src/modules/inventory/purchase.js";
import { today, day } from "../src/modules/forecast/data.js";
import { createRun } from "../src/modules/forecast/run.js";
import { recommendations } from "../src/modules/forecast/recommend.js";
assert.equal(process.env.NODE_ENV, "development");
const t = await db.transaction();
try {
  const ctx = {
    ...(await one(
      "SELECT id actor,store_id store FROM users WHERE email='owner@aroma.test'",
      {},
      t,
    )),
    requestId: randomUUID(),
  };
  await query(
    "INSERT INTO suppliers(store_id,code,name) VALUES($store,$code,'QA delivery')",
    { ...ctx, code: randomUUID() },
    t,
  );
  const { supplierId } = await one(
    "SELECT id supplierId FROM suppliers WHERE store_id=$store AND status='ACTIVE' LIMIT 1",
    ctx,
    t,
  );
  const { stockItemId, variant, ingredient } = await one(
    "SELECT l.stock_item_id stockItemId,r.product_variant_id variant,s.ingredient_id ingredient FROM recipes r JOIN recipe_lines l ON l.recipe_id=r.id JOIN stock_items s ON s.id=l.stock_item_id WHERE r.store_id=$store AND r.status='ACTIVE' AND r.product_variant_id IS NOT NULL LIMIT 1",
    ctx,
    t,
  );
  const { id } = await createRun(t, ctx, {
    asOf: day(today(), -1),
    horizon: 7,
    model: "qa",
    ref: "0".repeat(64),
    payload: "{}",
    size: 2,
    options: "{}",
  });
  await query(
    "UPDATE ai_jobs SET status='SUCCEEDED' WHERE id=(SELECT job_id FROM forecast_runs WHERE id=$id)",
    { id },
    t,
  );
  await query(
    "INSERT INTO forecast_values(store_id,run_id,variant_id,target_date,prediction) VALUES($store,$id,$variant,$date,5)",
    { ...ctx, id, variant, date: today() },
    t,
  );
  const read = async () =>
    Number(
      (
        await recommendations(ctx.store, { runId: id, leadDays: 3 }, t)
      ).rows.find((x) => x.id === ingredient).inbound,
    );
  const before = await read();
  for (const n of [null, -1, 2, 3]) {
    const po = await savePO(t, ctx, null, {
      supplierId,
      dueAt: n === null ? undefined : day(today(), n) + "T23:59:59+07:00",
      lines: [{ stockItemId, qty: "12", unitPrice: "1" }],
    });
    await advance(t, ctx, po.id, { version: 1 }, "order");
  }
  assert.equal(await read(), before + 12);
  console.log(
    "PO delivery cutoff, missing date, overdue and UTC+7 boundary OK",
  );
} finally {
  await t.rollback();
  await db.close();
}
