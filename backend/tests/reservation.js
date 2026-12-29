import { once } from "../src/modules/catalog/bulk.js";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { one, query, transaction } from "../src/modules/auth/repository.js";
import { create, action } from "../src/modules/orders/service.js";
import { items } from "../src/modules/orders/quote.js";
try {
  const ctx = {
    ...(await one(
      "SELECT id actor,store_id store FROM users WHERE email='owner@aroma.test' LIMIT 1",
    )),
    requestId: randomUUID(),
  };
  const read = () =>
    one(
      "SELECT p.id productId,v.id variantId,FLOOR(p.quantity-p.reserved_quantity) remaining FROM products p JOIN product_variants v ON p.id=v.product_id WHERE p.store_id=$store AND p.code='SP030' LIMIT 1",
      ctx,
    );
  const { productId, variantId, remaining } = await read();
  const body = {
    type: "TAKEAWAY",
    items: items.parse([{ productId, variantId, qty: Number(remaining) }]),
  };
  const orders = await Promise.all(
    [1, 2].map(() => transaction((t) => create(t, ctx, body))),
  );
  await assert.rejects(
    transaction(async (t) => {
      await query(
        "UPDATE product_variants SET price_vnd=price_vnd+1 WHERE id=$variantId",
        { variantId },
        t,
      );
      await action(t, ctx, orders[0].id, "confirm", { version: 1 });
    }),
    { status: 409 },
  );
  assert.equal((await read()).remaining, remaining);
  await assert.rejects(
    transaction(async (t) => {
      await query(
        "UPDATE product_variants SET price_vnd=price_vnd+1 WHERE id=$variantId",
        { variantId },
        t,
      );
      const next = await action(t, ctx, orders[0].id, "confirm", {
        version: 1,
        prices: [orders[0].items[0].snapshot.unitPrice + 1],
      });
      assert.equal(next.total, orders[0].total + Number(remaining));
      throw Error("rollback test");
    }),
    /rollback test/,
  );
  const results = await Promise.allSettled(
    orders.map((o) =>
      once(ctx, "test.confirm", randomUUID(), { id: o.id }, (t) =>
        action(t, ctx, o.id, "confirm", { version: 1 }),
      ),
    ),
  );
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const failure = results.find((r) => r.status === "rejected").reason;
  assert.equal(Number((await read()).remaining), 0);
  for (const [i, o] of orders.entries())
    await transaction((t) =>
      action(t, ctx, o.id, "cancel", {
        version: results[i].value ? 2 : 1,
        reason: "QA reservation",
      }),
    );
  assert.equal((await read()).remaining, remaining);
  if (failure.status !== 409) throw failure;
  console.log("Changed price rollback, concurrent reserve, release passed");
} finally {
  await db.close();
}
