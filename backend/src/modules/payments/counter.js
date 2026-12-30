import { active } from "../people/shift.js";
import { once } from "../catalog/bulk.js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { id, requireValue as check } from "../auth/validator.js";
import { one, query } from "../auth/repository.js";
import { record, conflict } from "../catalog/service.js";
import { lastId } from "../orders/events.js";
import { lockBill } from "./bills.js";
import { fingerprint, payable, capture, credit } from "./ledger.js";
const positive = z.number().int().positive();
const input = z.strictObject({
  billVersion: positive,
  shiftId: id,
  allocationVnd: positive.optional(),
});
const providers = {
  CASH: {
    schema: input.extend({ tenderedVnd: positive }),
    verify(data, amount) {
      check(
        data.tenderedVnd >= amount,
        422,
        "INSUFFICIENT_TENDER",
        "Tiền nhận chưa đủ",
      );
      return { ref: randomUUID(), change: data.tenderedVnd - amount };
    },
  },
  MANUAL: {
    schema: input.extend({
      reference: z.string().trim().min(4).max(120),
      proof: z.string().trim().min(5).max(255),
      amountVnd: positive,
    }),
    verify(data, amount) {
      check(
        data.amountVnd === amount,
        422,
        "AMOUNT_MISMATCH",
        "Số tiền chưa khớp",
      );
      return { ref: data.reference, proof: data.proof, change: 0 };
    },
  },
};
export async function openShift(t, ctx, { openingCash }) {
  conflict(
    await one(
      "SELECT id FROM employees WHERE user_id=$actor AND store_id=$store AND status='ACTIVE' FOR UPDATE",
      ctx,
      t,
    ),
  );
  await query(
    "INSERT INTO shifts(store_id,employee_id,opening_cash) VALUES($store,$actor,$openingCash)",
    { ...ctx, openingCash },
    t,
  );
  const id = await lastId(t);
  await record(ctx, t, "shift", id, "open", null, { openingCash });
  return { id, version: 1 };
}
export async function settle(t, ctx, key, data, retry, provider) {
  const { order, bill } = await lockBill(t, ctx, key);
  const due = await payable(t, order, bill, data.billVersion);
  const shift = data.shiftId;
  await active(t, ctx, shift);
  const amount = data.allocationVnd ?? due;
  conflict(amount <= due);
  const evidence = providers[provider].verify(data, amount);
  const bind = {
    ...ctx,
    key,
    amount,
    provider,
    shift,
    hash: fingerprint(ctx, retry, provider),
    version: bill.version,
  };
  await query(
    "INSERT INTO payment_attempts(store_id,bill_id,provider,amount_vnd,status,idempotency_key,bill_version,actor_id,shift_id) VALUES($store,$key,$provider,$amount,'PAID',$hash,$version,$actor,$shift)",
    bind,
    t,
  );
  const attempt = await lastId(t);
  const transaction = await capture(t, ctx, {
    provider,
    amount,
    attempt,
    shift,
    ...evidence,
  });
  const result = await credit(t, ctx, order, bill, transaction, amount);
  await record(ctx, t, "payment", transaction, "confirm", null, {
    provider,
    amount,
    shift,
    reference: evidence.ref,
    tendered: data.tenderedVnd,
    change: evidence.change,
  });
  return { ...result, change: evidence.change };
}
export function counterRoutes(r, access, post) {
  r.get("/shifts", access("shift.open"), async (req, res) =>
    res.ok(
      await query(
        "SELECT id,version,opening_cash openingCash,starts_at startsAt,status FROM shifts WHERE store_id=$store AND employee_id=$actor AND status='OPEN'",
        req.ctx,
      ),
    ),
  );
  r.post("/shifts/open", access("shift.open"), async (req, res) => {
    const data = z
      .strictObject({ openingCash: z.number().int().nonnegative() })
      .parse(req.body);

    res.ok(
      await once(req.ctx, "shift.open", req.get("Idempotency-Key"), data, (t) =>
        openShift(t, req.ctx, data),
      ),
    );
  });
  for (const [provider, path] of Object.entries({
    CASH: "cash-payment",
    MANUAL: "manual-transfer",
  }))
    post(
      "/bills/:id/" + path,
      providers[provider].schema,
      (t, c, k, d, retry) => settle(t, c, k, d, retry, provider),
      "payment.confirm",
    );
}
