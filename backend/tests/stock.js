import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { one, query } from "../src/modules/auth/repository.js";
import { create, action, transition } from "../src/modules/orders/service.js";
import { items } from "../src/modules/orders/quote.js";
import { createStock } from "../src/modules/inventory/ledger.js";
import {
  movement,
  reconcile,
  count,
  approveCount,
} from "../src/modules/inventory/stock.js";
import { availability } from "../src/modules/inventory/recipe.js";
const t = await db.transaction();
try {
  const ctx = {
    ...(await one(
      "SELECT store_id store,id actor FROM users WHERE email='owner@aroma.test'",
      {},
      t,
    )),
    requestId: randomUUID(),
  };
  const product = await one(
    "SELECT product_id productId,id variantId FROM product_variants WHERE store_id=$store AND sku='SP030-0'",
    ctx,
    t,
  );
  const old = await one(
    "SELECT id FROM stock_items WHERE product_variant_id=$variantId",
    product,
    t,
  );
  const stock =
    old?.id ??
    (await createStock(t, ctx.store, "pcs", null, product.variantId));
  const existing = await availability(t, ctx.store, product.variantId);
  const get = () =>
    one(
      "SELECT * FROM stock_balances WHERE stock_item_id=$stock",
      { stock },
      t,
    );
  const initial = Number((await get()).on_hand);
  const receive = (lotCode, days) =>
    movement(
      t,
      ctx,
      {
        stockItemId: stock,
        qty: "2",
        unitCost: "250",
        lotCode,
        expiresAt: new Date(Date.now() + days * 86400000).toISOString(),
        reason: "QA",
      },
      "RECEIVE",
    );
  await receive("old", -1);
  await receive("later", 10);
  const soon = await receive("soon", 1);
  assert.equal(
    Number(await availability(t, ctx.store, product.variantId)),
    Number(existing) + 4,
  );
  const submit = async () => {
    const order = await create(t, ctx, {
      type: "TAKEAWAY",
      items: items.parse([{ ...product, qty: 1 }]),
    });
    await action(t, ctx, order.id, "confirm", { version: 1 });
    return order.items[0].id;
  };
  const a = await submit();
  assert.equal(
    (
      await one(
        "SELECT lot_id FROM inventory_reservations WHERE order_item_id=$a",
        { a },
        t,
      )
    ).lot_id,
    soon.lotId,
  );
  await transition(t, ctx, a, "cancel", { version: 2, reason: "QA release" });
  assert.equal(Number((await get()).on_hand), initial + 6);
  const b = await submit();
  await transition(t, ctx, b, "start", { version: 2 });
  await transition(t, ctx, b, "cancel", { version: 3, reason: "QA waste" });
  assert.equal(Number((await get()).on_hand), initial + 5);
  assert.equal(
    (
      await one(
        "SELECT status FROM inventory_reservations WHERE order_item_id=$b",
        { b },
        t,
      )
    ).status,
    "WASTED",
  );
  const lot = await one(
    "SELECT version FROM stock_lots WHERE id=$lotId",
    soon,
    t,
  );
  const doc = await count(t, ctx, {
    reason: "QA count",
    lines: [{ lotId: soon.lotId, version: lot.version, qty: "0" }],
  });
  await approveCount(t, ctx, doc.id, doc);
  assert.equal(Number((await get()).on_hand), initial + 4);
  assert.deepEqual(await reconcile(ctx.store, t), []);
  assert.equal(
    (
      await query(
        "SELECT id FROM inventory_transactions WHERE reference_id=$b AND type='CONSUME'",
        { b },
        t,
      )
    ).length,
    1,
  );
  console.log(
    "T25 reserve, release, waste, T27 expiry, FEFO, count and ledger passed",
  );
} finally {
  await t.rollback();
  await db.close();
}
