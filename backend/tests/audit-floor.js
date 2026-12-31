import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { db } from "../src/database/index.js";
import { one, query } from "../src/modules/auth/repository.js";
import { floor, open } from "../src/modules/orders/floor.js";
import { quote, items } from "../src/modules/orders/quote.js";
import { requirements, D } from "../src/modules/inventory/recipe.js";
import { create, action, transition } from "../src/modules/orders/service.js";
import { split, changeBill } from "../src/modules/payments/bills.js";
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
  const { store } = ctx;
  const { id } = (await floor(store, t)).find((x) => x.status === "FREE");
  const state = async () =>
    (await floor(store, t)).find((x) => x.id === id).status;
  await query(
    "INSERT INTO reservations(store_id,table_id,guest_name,phone,start_at,end_at,party_size,status) VALUES($store,$id,'QA','+84900000000',UTC_TIMESTAMP()-INTERVAL 1 MINUTE,UTC_TIMESTAMP()+INTERVAL 1 HOUR,1,'CONFIRMED')",
    { store, id },
    t,
  );
  assert.equal(await state(), "RESERVED");
  await assert.rejects(open(t, ctx, id), { status: 409 });
  await query(
    "UPDATE reservations SET status='ARRIVED' WHERE table_id=$id AND status='CONFIRMED' AND start_at<=UTC_TIMESTAMP() AND end_at>UTC_TIMESTAMP()",
    { id },
    t,
  );
  const session = await open(t, ctx, id);
  assert.equal(await state(), "OCCUPIED");
  const lines = items.parse(
    (
      await query(
        "SELECT p.id productId,v.id variantId FROM product_variants v JOIN products p ON p.id=v.product_id WHERE p.store_id=$store AND p.code='SP001' AND v.status='ACTIVE' ORDER BY v.id LIMIT 2",
        ctx,
        t,
      )
    ).map((x) => ({ ...x, qty: 1 })),
  );
  assert.equal(lines.length, 2);
  const order = await create(t, ctx, {
    type: "DINE_IN",
    tableSessionId: session.id,
    items: [lines[0]],
  });
  await action(t, ctx, order.id, "confirm", { version: 1 });
  for (const [i, op] of ["start", "ready", "serve"].entries())
    await transition(t, ctx, order.items[0].id, op, { version: i + 2 });
  const [bill] = await split(t, ctx, order.id, {
    version: 5,
    amounts: [order.total],
  });
  await changeBill(t, ctx, bill.id, "lock", { version: 1 });
  assert.equal(await state(), "WAITING_PAYMENT");
  const [a, b] = await Promise.all(
    lines.map((x) => requirements(t, store, x.variantId)),
  );
  const { stock, qty } = a.lines.find((l) =>
    b.lines.some((r) => l.stock === r.stock),
  );
  const amount = D.max(qty, b.lines.find((l) => l.stock === stock).qty).toFixed(
    6,
  );
  await query(
    "UPDATE stock_lots SET on_hand=reserved WHERE stock_item_id=$stock",
    { stock },
    t,
  );
  await query(
    "UPDATE stock_lots SET on_hand=reserved+$amount WHERE stock_item_id=$stock AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP()) LIMIT 1",
    { amount, stock },
    t,
  );
  for (const l of lines) await quote(store, [l], t);
  await assert.rejects(quote(store, lines, t), { status: 422 });
  console.log("Reserved, occupied, waiting payment and shared stock passed");
} finally {
  await t.rollback();
  await db.close();
}
