import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { db } from "../src/database/index.js";
import { query, one } from "../src/modules/auth/repository.js";
import { action } from "../src/modules/orders/service.js";
import { split, changeBill, allocate } from "../src/modules/payments/bills.js";
const lines = [
  { id: "1", qty: 2, unit_price_vnd: 35000, discount_vnd: 3001 },
  { id: "2", qty: 1, unit_price_vnd: 55000, discount_vnd: 1999 },
];
const groups = [
  [{ itemId: "1", qty: 1 }],
  [
    { itemId: "1", qty: 1 },
    { itemId: "2", qty: 1 },
  ],
];
assert.deepEqual(
  allocate(lines, 120000, { groups }).map((b) => b.due),
  [33500, 86500],
);
assert.throws(() => allocate(lines, 120000, { groups: groups.slice(0, 1) }));
for (let i = 1; i < 120000; i += 313) {
  const parts = allocate(lines, 120000, { amounts: [i, 120000 - i] });
  assert.deepEqual(
    parts.map((p) => p.due),
    [i, 120000 - i],
  );
  assert.equal(
    parts
      .flatMap((p) => p.rows)
      .filter((p) => p.itemId === "1")
      .reduce((n, p) => n + p.value, 0),
    66999,
  );
}
const t = await db.transaction();
try {
  const ctx = {
    ...(await one(
      "SELECT id actor,store_id store FROM users WHERE email='owner@aroma.test' LIMIT 1",
      {},
      t,
    )),
    requestId: randomUUID(),
  };
  const { id, version, total_vnd } = await one(
    "SELECT id,version,total_vnd FROM orders WHERE store_id=$store AND status='SERVED' AND payment_status='UNPAID' AND NOT EXISTS(SELECT 1 FROM bills WHERE order_id=orders.id AND status<>'VOID') LIMIT 1 FOR UPDATE",
    ctx,
    t,
  );
  const data = { version, amounts: [333, Number(total_vnd) - 333] };
  const [bill] = await split(t, ctx, id, data);
  await assert.rejects(split(t, ctx, id, data), { status: 409 });
  await changeBill(t, ctx, bill.id, "lock", { version: 1 });
  await assert.rejects(action(t, ctx, id, "items", { version: version + 2 }), {
    status: 409,
  });
  await assert.rejects(changeBill(t, ctx, bill.id, "lock", { version: 1 }), {
    status: 409,
  });
  assert.deepEqual(
    await changeBill(t, ctx, bill.id, "void", { version: 2, reason: "test" }),
    [],
  );
  assert.equal(
    (
      await query(
        "SELECT id FROM bills WHERE order_id=$id AND status='VOID'",
        { id },
        t,
      )
    ).length >= 2,
    true,
  );
  console.log(
    "Split by qty/amount, rounding, stale versions, lock, void and edit guard passed",
  );
} finally {
  await t.rollback();
  await db.close();
}
