import { openShift } from "../src/modules/payments/counter.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { one, transaction } from "../src/modules/auth/repository.js";
import { create, action, transition } from "../src/modules/orders/service.js";
import { items } from "../src/modules/orders/quote.js";
import { split, changeBill } from "../src/modules/payments/bills.js";
import { begin } from "../src/modules/payments/attempts.js";
export async function checkout({ servedOnly = false } = {}) {
  if (process.env.NODE_ENV !== "development") throw Error("Development only");
  const ctx = {
    ...(await one(
      "SELECT id actor,store_id store FROM users WHERE email='owner@aroma.test' LIMIT 1",
    )),
    requestId: randomUUID(),
  };
  if (!(await one("SELECT id FROM shifts WHERE active_employee=$actor", ctx)))
    await transaction((t) => openShift(t, ctx, { openingCash: 0 }));
  const variant = await one(
    "SELECT p.id productId,v.id variantId FROM products p JOIN product_variants v ON p.id=v.product_id WHERE p.code LIKE 'SP0%' AND v.available_qty>0 AND p.status='ACTIVE' AND v.status='ACTIVE' ORDER BY p.quantity-p.reserved_quantity DESC,p.id DESC LIMIT 1",
  );
  const { order, bill } = await transaction(async (t) => {
    const order = await create(t, ctx, {
      type: "TAKEAWAY",
      items: items.parse([{ ...variant, qty: 1, note: "QA checkout" }]),
    });
    await action(t, ctx, order.id, "confirm", { version: 1 });
    const setting = await one(
      "SELECT value_json policy FROM system_settings WHERE store_id=$store AND `key`='checkout'",
      ctx,
      t,
    );
    if (!setting.policy.prepay)
      await assert.rejects(
        split(t, ctx, order.id, { version: 2, amounts: [order.total] }),
        { status: 409 },
      );
    for (const [i, op] of ["start", "ready", "serve"].entries())
      await transition(t, ctx, order.items[0].id, op, { version: i + 2 });
    if (servedOnly) return { order: { ...order, version: 5 } };
    const [bill] = await split(t, ctx, order.id, {
      version: 5,
      amounts: [order.total],
    });
    await changeBill(t, ctx, bill.id, "lock", { version: 1 });
    return { order, bill };
  });
  if (servedOnly) return { order };
  const body = { billVersion: 2, method: "PAYOS" };
  const provider = {
    createPayment: async ({ orderCode }) => ({
      linkId: randomUUID(),
      url: "https://example.test/" + orderCode,
      qr: "TEST ONLY",
    }),
  };
  const start = (p = provider, d = body, retry = ctx.requestId) =>
    begin(p, ctx, bill.id, d, retry);
  return { order, bill, ctx, start, body, provider };
}
