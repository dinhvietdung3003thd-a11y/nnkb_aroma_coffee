import { resolve } from "../src/modules/payments/resolve.js";
import { transaction, query } from "../src/modules/auth/repository.js";
import { randomBytes, randomUUID } from "node:crypto";
import { PayOS } from "@payos/node";
import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { one } from "../src/modules/auth/repository.js";
import { checkout } from "./checkout-fixture.js";
import { webhook, sync } from "../src/modules/payments/evidence.js";
import { payos } from "../src/modules/payments/payos.js";
const key = randomBytes(32).toString("hex");
const sdk = new PayOS({
  clientId: "test-only",
  apiKey: "test-only",
  checksumKey: key,
});
const provider = payos({
  PAYMENT_PAYOS: "true",
  PAYOS_CLIENT_ID: "test-only",
  PAYOS_API_KEY: "test-only",
  PAYOS_CHECKSUM_KEY: key,
  PAYOS_RETURN_URL: "https://example.test/return",
  PAYOS_CANCEL_URL: "https://example.test/cancel",
  PAYOS_WEBHOOK_STORAGE_KEY: key,
});
try {
  for (const scenario of ["exact", "partial", "over", "late"]) {
    const { ctx, bill, start, order } = await checkout();
    const a = await start();
    const linkId = (
      await one(
        "SELECT provider_link_id linkId FROM payment_attempts WHERE id=$attemptId",
        a,
      )
    ).linkId;
    const total = order.total;
    const data = {
      orderCode: Number(a.code),
      paymentLinkId: linkId,
      description: a.description,
      reference: randomUUID(),
      accountNumber: "QA",
      currency: "VND",
      amount:
        scenario === "partial" ? 1000 : scenario === "over" ? total + 1 : total,
      transactionDateTime: new Date(Date.now() + 7 * 3600000)
        .toISOString()
        .slice(0, 19)
        .replace("T", " "),
      code: "00",
      desc: "success",
    };
    const send = async (row) =>
      webhook(
        provider,
        ctx,
        {
          code: "00",
          success: true,
          data: row,
          signature: await sdk.crypto.createSignatureFromObj(row, key),
        },
        key,
      );
    const check = async (status) =>
      assert.equal(
        (
          await one(
            "SELECT payment_status status FROM orders WHERE id=$id",
            order,
          )
        ).status,
        status,
      );
    const result = {
      orderCode: data.orderCode,
      linkId,
      amount: total,
      amountPaid: 0,
      transactions: [],
      status: "CANCELLED",
    };
    if (scenario === "late") await sync(ctx, a.attemptId, result);
    await assert.rejects(
      webhook(provider, ctx, { data, signature: "invalid" }, key),
      { status: 400 },
    );
    await check("UNPAID");
    await Promise.all(
      Array.from({ length: scenario === "exact" ? 10 : 1 }, () => send(data)),
    );
    if (scenario === "partial") {
      await check("PARTIAL");
      await send({ ...data, reference: randomUUID(), amount: total - 1000 });
    }
    if (scenario === "exact") {
      const cumulative = {
        ...result,
        status: "PAID",
        amountPaid: total,
        transactions: [data],
      };
      await sync(ctx, a.attemptId, cumulative);
      await sync(ctx, a.attemptId, cumulative);
      await send({ ...data, orderCode: 0, reference: randomUUID() });
    }
    const paid = ["exact", "partial"].includes(scenario);
    await check(paid ? "PAID" : "RECONCILIATION_REQUIRED");
    assert.equal(
      Number(
        (await one("SELECT COUNT(*) n FROM invoices WHERE bill_id=$id", bill))
          .n,
      ),
      paid ? 1 : 0,
    );
    assert.equal(
      Number(
        (
          await one(
            "SELECT SUM(amount_vnd) n FROM payment_transactions WHERE attempt_id=$attemptId",
            a,
          )
        ).n,
      ),
      scenario === "partial" ? total : data.amount,
    );
    if (scenario === "late") {
      const row = await one(
        "SELECT id FROM reconciliation_cases WHERE attempt_id=$attemptId",
        a,
      );
      const run = () =>
        transaction((t) =>
          resolve(t, ctx, row.id, {
            version: 1,
            action: "APPLY",
            reason: "QA verified",
            reference: data.reference,
          }),
        );
      await run();
      await assert.rejects(run(), { status: 409 });
      await check("PAID");
    }
    if (scenario === "over") {
      const extra = { ...data, reference: randomUUID() };
      await send(extra);
      const cases = await query(
        "SELECT id FROM reconciliation_cases WHERE attempt_id=$attemptId AND status='OPEN'",
        a,
      );
      assert.equal(cases.length, 2);
      for (const row of cases)
        await transaction((t) =>
          resolve(t, ctx, row.id, {
            version: 1,
            action: "RETURNED",
            reason: "QA returned",
            reference: randomUUID(),
          }),
        );
      await check("UNPAID");
    }
    console.log(scenario, "passed");
  }
} finally {
  await db.close();
}
