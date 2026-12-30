import { randomUUID } from "node:crypto";
import { once } from "node:events";
import assert from "node:assert/strict";
import { Router } from "express";
import { createApp } from "../src/app.js";
import { db } from "../src/database/index.js";
import { one, transaction } from "../src/modules/auth/repository.js";
import { guestOrders } from "../src/modules/public/orders.js";
import { issue, verify } from "../src/modules/public/session.js";
import { open, change } from "../src/modules/orders/floor.js";
import { action, transition } from "../src/modules/orders/service.js";
import { sync } from "../src/modules/payments/evidence.js";
if (process.env.NODE_ENV !== "development") throw Error("Development only");
const cfg = {
  JWT_ACCESS_SECRET: randomUUID(),
  JWT_REFRESH_SECRET: randomUUID(),
};
let calls = 0,
  server;
try {
  const c = {
    ...(await one(
      "SELECT id actor,store_id store FROM users WHERE email='owner@aroma.test'",
    )),
    requestId: randomUUID(),
  };
  const { id, table } = await one(
    "SELECT id,qr_public_code AS `table` FROM tables WHERE store_id=$store AND status='FREE' AND NOT EXISTS(SELECT 1 FROM table_sessions WHERE active_table_key=tables.id) LIMIT 1",
    c,
  );
  const s = await transaction((t) => open(t, c, id));
  async function guest() {
    const { pin } = await transaction((t) => issue(t, cfg, c, s.id, 1));
    return (await transaction((t) => verify(t, cfg, c.store, { table, pin })))
      .token;
  }
  const token = await guest(),
    stranger = await guest();
  const router = Router();
  router.use((req, res, next) => {
    req.store = c.store;
    res.ok = (data) => res.json({ data });
    next();
  });
  guestOrders(router, cfg, {
    createPayment: async ({ orderCode }) => {
      calls++;
      return {
        qr: "TEST ONLY",
        url: "https://example.test/" + orderCode,
        linkId: randomUUID(),
      };
    },
  });
  server = createApp({ routes: router }).listen(0, "127.0.0.1");
  await once(server, "listening");
  async function call(
    path,
    body,
    status = 200,
    bearer = token,
    key = randomUUID(),
  ) {
    const r = await fetch(
      "http://127.0.0.1:" + server.address().port + "/api/v1/orders" + path,
      {
        method: body ? "POST" : "GET",
        body: JSON.stringify(body),
        headers: {
          Authorization: "Bearer " + bearer,
          "Content-Type": "application/json",
          "Idempotency-Key": key,
        },
      },
    );
    const payload = await r.json();
    assert.equal(r.status, status, payload.error?.code);
    return payload.data;
  }
  const v = await one(
    "SELECT v.id variantId,v.product_id productId,v.price_vnd price FROM product_variants v JOIN products p ON v.product_id=p.id WHERE p.store_id=$store AND p.code='SP001' AND v.status='ACTIVE' AND v.available_qty>0 LIMIT 1",
    c,
  );
  const expectedTotal = Number(v.price);
  const body = {
    items: [{ productId: v.productId, variantId: v.variantId, qty: 1 }],
    expectedTotal,
  };
  const retry = randomUUID();
  const a = await call("", body, 200, token, retry);
  assert.equal((await call("", body, 200, token, retry)).token, a.token);
  assert.equal(a.order.status, "PENDING");
  const path = "/" + a.token;
  await call(path, undefined, 404, stranger);
  await call(path + "/checkout", { version: 1, expectedTotal }, 409);
  const o = await one(
    "SELECT o.id,i.id item FROM orders o JOIN order_items i ON i.order_id=o.id WHERE o.code=$code",
    a.order,
  );
  await transaction((t) => action(t, c, o.id, "confirm", { version: 1 }));
  for (const [i, op] of ["start", "ready", "serve"].entries())
    await transaction((t) => transition(t, c, o.item, op, { version: i + 2 }));
  const served = await call(path);
  assert.equal(served.status, "SERVED");
  assert(
    !JSON.stringify(served).match(/customer|actor|station|phone|email|cost/i),
  );
  const payKey = randomUUID();
  const pay = () =>
    call(
      path + "/checkout",
      { version: served.version, expectedTotal },
      200,
      token,
      payKey,
    );
  await Promise.all([pay(), pay()]);
  assert.equal(calls, 1);
  assert.equal((await call(path + "/payment")).attempt.qrPayload, "TEST ONLY");
  await call(path + "/payment", undefined, 404, stranger);
  const received = await one(
    "SELECT a.id,a.provider_link_id linkId,a.provider_order_code code FROM payment_attempts a JOIN bills b ON a.bill_id=b.id WHERE b.order_id=$id AND a.actor_id IS NULL AND a.qr_ref='TEST ONLY'",
    o,
  );
  await sync(c, received.id, {
    linkId: received.linkId,
    orderCode: Number(received.code),
    amount: expectedTotal,
    status: "PAID",
    amountPaid: expectedTotal,
    transactions: [
      {
        amount: expectedTotal,
        reference: randomUUID(),
        transactionDateTime: new Date(Date.now() + 25200000)
          .toISOString()
          .slice(0, 19)
          .replace("T", " "),
      },
    ],
  });
  assert.equal((await call(path + "/payment")).paymentStatus, "PAID");
  assert.equal((await call(path)).receipts[0].total, expectedTotal);
  await transaction(async (t) => {
    const row = await one("SELECT version FROM orders WHERE id=$id", o, t);
    await action(t, c, o.id, "complete", { version: row.version });
    await change(t, c, s.id, "close", { version: 1 });
  });
  await call(path, undefined, 401);
  console.log(
    "T46 approval, same-table isolation, submit and checkout retries, revoke passed",
  );
} finally {
  server?.close();
  await db.close();
}
