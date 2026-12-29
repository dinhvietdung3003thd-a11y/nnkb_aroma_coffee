import { poll } from "../src/workers/reconcile.js";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { checkout } from "./checkout-fixture.js";
import { transaction, one, query } from "../src/modules/auth/repository.js";
import { changeBill } from "../src/modules/payments/bills.js";
import { action } from "../src/modules/orders/service.js";
try {
  for (const timeout of [false, true]) {
    const { order, bill, ctx, start, body, provider } = await checkout();
    let count = 0;
    const api = {
      createPayment: async (data) => {
        count++;
        assert.equal(data.amount, order.total);
        if (timeout) throw Error("ambiguous timeout");
        return provider.createPayment(data);
      },
    };
    const [a, b] = await Promise.all([start(api), start(api)]);
    assert.equal(a.attemptId, b.attemptId);
    assert.equal(count, 1);
    const result = await start(api);
    assert.equal(result.amountVnd, order.total);
    assert.equal(result.status, timeout ? "CREATING" : "PENDING");
    assert.equal(count, 1);
    await assert.rejects(start(api, body, randomUUID()), { status: 409 });
    await assert.rejects(start(api, { ...body, allocationVnd: 1 }), {
      status: 409,
    });
    assert.equal(
      (await one("SELECT payment_status FROM orders WHERE id=$id", order))
        .payment_status,
      "UNPAID",
    );
    if (timeout) {
      await query(
        "UPDATE payment_attempts SET next_poll_at=UTC_TIMESTAMP() WHERE id=$attemptId",
        result,
      );
      let queried;
      const remote = {
        getPaymentStatus: async (orderCode) => {
          queried = orderCode;
          return {
            orderCode,
            amount: order.total,
            status: "EXPIRED",
            linkId: randomUUID(),
            amountPaid: 0,
            transactions: [],
          };
        },
      };
      await poll(remote, 18, a.attemptId);
      await query(
        "UPDATE payment_attempts SET created_at=UTC_TIMESTAMP()-INTERVAL 1 DAY WHERE id=$attemptId",
        result,
      );
      assert.equal(await poll(remote, 18, a.attemptId), true);
      assert.equal(await poll(remote, 18, a.attemptId), false);
      assert.equal(queried, Number(a.code));
      assert.equal((await start(api)).status, "EXPIRED");
    }
    await transaction(async (t) => {
      await query(
        "UPDATE payment_attempts SET status='CANCELLED' WHERE id=$attemptId",
        result,
        t,
      );
      await changeBill(t, ctx, bill.id, "void", { version: 2, reason: "QA" });
      await action(t, ctx, order.id, "cancel", { version: 5, reason: "QA" });
    });
  }
  console.log(
    "Exact server amount, concurrent creation, ambiguous timeout, replay and unpaid redirect passed",
  );
} finally {
  await db.close();
}
