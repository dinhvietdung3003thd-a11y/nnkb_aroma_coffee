import { criteria, searchProducts } from "../src/modules/search/search.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { db } from "../src/database/index.js";
import { one, transaction } from "../src/modules/auth/repository.js";
import { once } from "../src/modules/catalog/bulk.js";
import { items } from "../src/modules/orders/quote.js";
import { create, action } from "../src/modules/orders/service.js";
import { reconcile } from "../src/modules/inventory/stock.js";
try {
  if (process.env.NODE_ENV !== "development") throw Error("Development only");
  const ctx = {
    ...(await one(
      "SELECT store_id store,id actor FROM users WHERE email='owner@aroma.test'",
    )),
    requestId: randomUUID(),
  };
  const read = () =>
    one(
      "SELECT product_id productId,id variantId,available_qty qty FROM product_variants WHERE store_id=$store AND sku='SP030-0'",
      ctx,
    );
  const { productId, variantId, qty } = await read();
  const orders = [];
  for (let i = 0; i < 8; i++)
    orders.push(
      await transaction((t) =>
        create(t, ctx, {
          type: "TAKEAWAY",
          items: items.parse([{ productId, variantId, qty: Number(qty) }]),
        }),
      ),
    );
  const results = await Promise.allSettled(
    orders.map((o) =>
      once(ctx, "reserve.race", randomUUID(), { id: o.id }, (t) =>
        action(t, ctx, o.id, "confirm", { version: 1 }),
      ),
    ),
  );
  const unavailable = await searchProducts(
    ctx.store,
    criteria.parse({ q: "SP030", available: "true" }),
    false,
  );
  const remaining = Number((await read()).qty);
  for (const [index, o] of orders.entries())
    await transaction((t) =>
      action(t, ctx, o.id, "cancel", {
        version: results[index].value ? 2 : 1,
        reason: "QA stock race",
      }),
    );
  assert.equal(results.filter((r) => r.value).length, 1);
  for (const r of results)
    if (r.reason && r.reason.status !== 409) throw r.reason;
  assert(!unavailable.data.some((r) => r.code === "SP030"));
  assert.equal(remaining, 0);
  assert.equal((await read()).qty, qty);
  assert.deepEqual(await reconcile(ctx.store), []);
  console.log("Eight contenders, one hold, seven conflicts, no drift");
} finally {
  await db.close();
}
