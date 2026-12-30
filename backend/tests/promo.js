import { checkout } from "./checkout-fixture.js";
import { once } from "../src/modules/catalog/bulk.js";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { one, query, transaction } from "../src/modules/auth/repository.js";
import { split, changeBill } from "../src/modules/payments/bills.js";
import {
  promotion,
  savePromo,
  calculate,
} from "../src/modules/people/promo.js";
try {
  const ctx = {
    ...(await one(
      "SELECT id actor,store_id store FROM users WHERE email='owner@aroma.test'",
    )),
    requestId: randomUUID(),
  };
  const code = "QA-" + randomUUID().toUpperCase();
  const p = promotion.parse({
    code,
    type: "FIXED",
    value: 5000,
    maxUsage: 1,
    status: "ACTIVE",
    startsAt: new Date(Date.now() - 10000).toISOString(),
    endsAt: new Date(Date.now() + 60000).toISOString(),
    rules: {},
  });
  const promo = {
    type: "HAPPY_HOUR",
    rules_json: { ...p.rules, from: "22:00", to: "02:00" },
    value: 10,
  };
  const lines = () => [
    { product_id: "1", qty: 2, net: 70000 },
    { product_id: "2", qty: 1, net: 55000 },
  ];
  assert.equal(calculate(promo, lines(), "22:00"), 12500);
  assert.throws(() => calculate(promo, lines(), "02:00"));
  assert.equal(
    calculate(
      {
        ...promo,
        type: "BUY_X_GET_Y",
        value: 100,
        rules_json: { ...p.rules, buy: 2, get: 1 },
      },
      lines(),
      "10:00",
    ),
    35000,
  );
  assert.equal(
    calculate(
      {
        ...promo,
        type: "COMBO",
        value: 5000,
        rules_json: { ...p.rules, products: ["1", "2"] },
      },
      lines(),
      "10:00",
    ),
    5000,
  );
  await transaction((t) => savePromo(t, ctx, null, p));
  const orders = [];
  for (let n = 0; n < 2; n++) {
    const { order } = await checkout({ servedOnly: true });
    orders.push({ ...order, total_vnd: order.total });
  }
  const { product_id: product } = await one(
    "SELECT product_id FROM order_items WHERE order_id=$id LIMIT 1",
    orders[0],
  );
  await transaction((t) =>
    savePromo(t, ctx, null, {
      ...p,
      code: code + "-SKU",
      status: "INACTIVE",
      rules: { ...p.rules, products: [product] },
    }),
  );
  await assert.rejects(
    transaction((t) =>
      savePromo(t, ctx, null, {
        ...p,
        code: code + "-BAD",
        rules: { ...p.rules, products: ["999999999999999999"] },
      }),
    ),
    { status: 422 },
  );
  const results = await Promise.allSettled(
    orders.map((o) =>
      once(ctx, "test.promo", randomUUID(), o, (t) =>
        split(t, ctx, o.id, {
          version: o.version,
          codes: [code],
          expectedTotal: Number(o.total_vnd) - 5000,
          amounts: [Number(o.total_vnd) - 5000],
        }),
      ),
    ),
  );
  const won = results.filter((r) => r.value);
  if (!won.length) throw results[0].reason;
  assert.equal(won.length, 1);
  const fail = results.find((r) => r.reason).reason;
  if (fail.status !== 422) throw fail;
  const bill = won[0].value[0];
  await transaction((t) => changeBill(t, ctx, bill.id, "lock", { version: 1 }));
  await transaction((t) =>
    changeBill(t, ctx, bill.id, "void", { version: 2, reason: "QA" }),
  );
  await query("UPDATE promotions SET status='INACTIVE' WHERE code=$code", {
    code,
  });
  console.log(
    "T29 concurrent last usage, overnight window, combo, buy X get Y, lock and void passed",
  );
} finally {
  await db.close();
}
