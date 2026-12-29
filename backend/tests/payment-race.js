import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { one, transaction } from "../src/modules/auth/repository.js";
import { once } from "../src/modules/catalog/bulk.js";
import { checkout } from "./checkout-fixture.js";
import { openShift, settle } from "../src/modules/payments/counter.js";
import { sync } from "../src/modules/payments/evidence.js";
import { changeBill } from "../src/modules/payments/bills.js";
import { action } from "../src/modules/orders/service.js";
try {
  const { ctx, bill, order, start } = await checkout();
  const shift =
    (await one("SELECT id FROM shifts WHERE active_employee=$actor", ctx)) ??
    (await transaction((t) => openShift(t, ctx, { openingCash: 0 })));
  const retry = randomUUID(),
    data = { shiftId: shift.id, billVersion: 2, tenderedVnd: order.total };
  const cash = () =>
    once(ctx, "race.cash", retry, data, (t) =>
      settle(t, ctx, bill.id, data, retry, "CASH"),
    );
  const [qr, money] = await Promise.allSettled([start(), cash()]);
  assert.equal([qr, money].filter((r) => r.status === "fulfilled").length, 1);
  const failure = [qr, money].find((r) => r.status === "rejected").reason;
  if (failure.status !== 409) throw failure;
  if (qr.value) {
    const a = qr.value;
    const row = await one(
      "SELECT provider_link_id linkId FROM payment_attempts WHERE id=$attemptId",
      a,
    );
    await sync(ctx, a.attemptId, {
      ...row,
      orderCode: Number(a.code),
      amount: order.total,
      status: "CANCELLED",
      amountPaid: 0,
      transactions: [],
    });
    await transaction(async (t) => {
      await changeBill(t, ctx, bill.id, "void", {
        version: 2,
        reason: "QA race",
      });
      await action(t, ctx, order.id, "cancel", {
        version: 5,
        reason: "QA race",
      });
    });
  } else assert.deepEqual(await cash(), money.value);
  const total = await one(
    "SELECT COALESCE(SUM(allocated_vnd),0) paid FROM payment_allocations WHERE bill_id=$id",
    bill,
  );
  assert.equal(Number(total.paid), money.value ? order.total : 0);
  console.log("T22 QR vs cash serialized, ledger exact");
} finally {
  await db.close();
}
