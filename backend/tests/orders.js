import { db } from "../src/database/index.js";
import { one, transaction } from "../src/modules/auth/repository.js";
import { once } from "../src/modules/catalog/bulk.js";
import {
  create,
  action,
  transition,
  editPending,
} from "../src/modules/orders/service.js";
import { items } from "../src/modules/orders/quote.js";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
try {
  const ctx = {
    ...(await one(
      "SELECT id actor,store_id store FROM users WHERE email='owner@aroma.test' LIMIT 1",
    )),
    requestId: randomUUID(),
  };
  const variant = await one(
    "SELECT product_id productId,id variantId FROM product_variants WHERE status='ACTIVE' ORDER BY id LIMIT 1",
  );
  const body = {
    type: "TAKEAWAY",
    items: items.parse([{ ...variant, qty: 1 }]),
  };
  const send = () =>
    once(ctx, "order.test", ctx.requestId, body, (t) => create(t, ctx, body));
  const [a, b] = await Promise.all([send(), send()]);
  assert.equal(a.id, b.id);
  await assert.rejects(
    once(ctx, "order.test", ctx.requestId, {}, () => {}),
    { status: 409 },
  );
  const item = a.items[0].id;
  const patched = await transaction((t) =>
    editPending(t, ctx, a.id, item, { qty: 2, note: "ít đá", version: 1 }),
  );
  assert.equal(patched.total, 2 * a.total);
  const run = (op, version, data = {}) =>
    transaction((t) => action(t, ctx, a.id, op, { version, ...data }));
  const step = (op, version) =>
    transaction((t) => transition(t, ctx, item, op, { version }));
  await run("confirm", 2);
  await assert.rejects(step("ready", 3), { status: 409 });
  await step("start", 3);
  await step("ready", 4);
  const updated = await run("items", 5, body);
  assert.equal(updated.status, "CONFIRMED");
  assert.equal(updated.items[0].status, "READY");
  await step("serve", 5);
  const result = await transaction((t) =>
    transition(t, ctx, updated.items[1].id, "cancel", {
      version: 1,
      reason: "QA",
    }),
  );
  assert.equal(result.status, "SERVED");
  assert.equal(result.total, patched.total);
  await assert.rejects(run("complete", result.version), { status: 409 });
  console.log(
    "T15 concurrent replay, T16 invalid transition, add after READY and unpaid completion guard passed",
  );
} finally {
  await db.close();
}
