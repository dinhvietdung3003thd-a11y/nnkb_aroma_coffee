import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { one, query } from "../src/modules/auth/repository.js";
import { detail } from "../src/modules/catalog/service.js";
import { copy } from "../src/modules/catalog/bulk.js";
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
  const { id } = await one(
    "SELECT p.id FROM products p JOIN product_variants v ON p.id=v.product_id JOIN recipes r ON r.product_variant_id=v.id WHERE p.tracking_mode='RECIPE' AND r.status='ACTIVE' AND p.status='ACTIVE' AND p.store_id=$store ORDER BY p.id LIMIT 1",
    ctx,
    t,
  );
  const draft = await copy(ctx, t, await detail(ctx.store, id, t), []);
  const rows = (p, status) =>
    query(
      "SELECT v.label,l.stock_item_id,l.amount_base,l.waste_factor FROM product_variants v JOIN recipes r ON r.product_variant_id=v.id JOIN recipe_lines l ON r.id=l.recipe_id WHERE v.product_id=$p AND v.status='ACTIVE' AND r.status=$status ORDER BY v.id,l.stock_item_id",
      { p, status },
      t,
    );
  const original = await rows(id, "ACTIVE");
  assert.ok(original.length);
  assert.deepEqual(await rows(draft, "DRAFT"), original);
  assert.deepEqual(await rows(draft, "ACTIVE"), []);
  const product = await detail(ctx.store, draft, t);
  assert.equal(product.status, "DRAFT");
  assert.equal(Number(product.quantity), 0);
  console.log("Original and draft recipe lines", original.length);
} finally {
  await t.rollback();
  await db.close();
}
