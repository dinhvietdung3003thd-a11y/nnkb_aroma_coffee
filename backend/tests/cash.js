import { receipt } from "../src/modules/payments/invoices.js";
import { requestRefund, progress } from "../src/modules/payments/refunds.js";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { one } from "../src/modules/auth/repository.js";
import { split, changeBill } from "../src/modules/payments/bills.js";
import { openShift, settle } from "../src/modules/payments/counter.js";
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
  const total = Number(total_vnd);
  const [bill] = await split(t, ctx, id, { version, amounts: [total] });
  await changeBill(t, ctx, bill.id, "lock", { version: 1 });
  const pay = (data, method = "CASH") =>
    settle(t, ctx, bill.id, data, randomUUID(), method);
  await assert.rejects(
    pay({ billVersion: 2, shiftId: "999999999", tenderedVnd: total }),
    { status: 409 },
  );
  const shift =
    (await one("SELECT id FROM shifts WHERE active_employee=$actor", ctx, t)) ??
    (await openShift(t, ctx, { openingCash: 100000 }));
  const base = { billVersion: 2, shiftId: shift.id };
  await assert.rejects(pay({ ...base, tenderedVnd: total - 1 }), {
    status: 422,
  });
  const first = await pay({
    ...base,
    tenderedVnd: 20000,
    allocationVnd: 10000,
  });
  assert.equal(first.change, 10000);
  assert.equal(first.status, "PARTIAL");
  assert.equal(first.invoiceId, null);
  const second = await pay(
    {
      ...base,
      billVersion: 3,
      reference: randomUUID(),
      proof: "QA receipt",
      amountVnd: total - 10000,
    },
    "MANUAL",
  );
  assert.equal(second.status, "PAID");
  assert(second.invoiceId);
  await assert.rejects(pay({ ...base, billVersion: 4, tenderedVnd: total }), {
    status: 409,
  });
  const invoice = await one(
    "SELECT invoice_no code,issued_at issuedAt,total_vnd total,snapshot_json snapshot FROM invoices WHERE id=$id",
    { id: second.invoiceId },
    t,
  );
  assert.equal(
    invoice.snapshot.payments.reduce((s, r) => s + Number(r.amount), 0),
    total,
  );
  assert.equal(
    Number(
      (
        await one(
          "SELECT COUNT(*) n FROM audit_logs WHERE request_id=$requestId AND action='payment.confirm'",
          ctx,
          t,
        )
      ).n,
    ),
    2,
  );
  for (const width of [58, 80]) {
    async function render() {
      const parts = [];
      for await (const part of receipt(invoice, width)) parts.push(part);
      return Buffer.concat(parts);
    }
    const pdf = await render();
    assert.equal(pdf.subarray(0, 4).toString(), "%PDF");
    assert.deepEqual(pdf, await render());
  }
  const manager = {
    ...ctx,
    actor: (
      await one(
        "SELECT id FROM users WHERE store_id=$store AND id<>$actor LIMIT 1",
        ctx,
        t,
      )
    ).id,
  };
  const request = { amountVnd: 10000, billId: bill.id, reason: "QA refund" };
  const refund = await requestRefund(
    t,
    ctx,
    first.transactionId,
    request,
    randomUUID(),
  );
  await assert.rejects(
    requestRefund(t, ctx, first.transactionId, request, randomUUID()),
    { status: 409 },
  );
  await assert.rejects(progress(t, ctx, refund.id, { version: 1 }, "approve"), {
    status: 403,
  });
  await progress(
    t,
    manager,
    refund.id,
    { version: 1, reason: "Reviewed" },
    "approve",
  );
  const proof = {
    version: 2,
    reference: randomUUID(),
    proof: "Verified receipt",
    shiftId: shift.id,
  };
  await progress(t, ctx, refund.id, proof, "complete");
  await assert.rejects(progress(t, ctx, refund.id, proof, "complete"), {
    status: 409,
  });
  assert.equal(
    (
      await one(
        "SELECT payment_status state FROM orders WHERE id=$id",
        { id },
        t,
      )
    ).state,
    "PARTIALLY_REFUNDED",
  );
  console.log(
    "Refund approval separation, original payment cap and replay passed",
  );
  console.log(
    "Shift guard, tender, change, partial cash, manual, invoice, audit and duplicate guard passed",
  );
} finally {
  await t.rollback();
  await db.close();
}
