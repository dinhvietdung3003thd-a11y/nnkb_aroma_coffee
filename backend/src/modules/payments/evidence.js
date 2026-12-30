import { createHash, createCipheriv, randomBytes } from "node:crypto";
import { z } from "zod";
import { query, one, transaction } from "../auth/repository.js";
import { found, conflict } from "../catalog/service.js";
import { emit } from "../orders/events.js";
import { lockBill, touch } from "./bills.js";
import { outstanding, capture, credit } from "./ledger.js";
import { configured } from "./payos.js";
const hash = (value) => createHash("sha256").update(value).digest("hex");
function encrypt(value, key) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", Buffer.from(key, "hex"), iv);
  const body = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]);
}
const transfer = z.object({
  reference: z.string().trim().min(1).max(191),
  amount: z.number().int().positive(),
  transactionDateTime: z.string().regex(/^\d{4}-\d\d-\d\d[ T]\d\d:\d\d:\d\d$/),
});
async function load(t, ctx, id) {
  const info = await one(
    "SELECT bill_id FROM payment_attempts WHERE store_id=$store AND id=$id AND provider='PAYOS'",
    { store: ctx.store, id },
    t,
  );
  found(info);
  const pair = await lockBill(t, ctx, info.bill_id);
  const attempt = await one(
    "SELECT * FROM payment_attempts WHERE id=$id FOR UPDATE",
    { id },
    t,
  );
  return { ...pair, attempt };
}
export async function issue(t, ctx, state, txn, reason, expected, actual) {
  const bind = {
    store: ctx.store,
    id: state?.attempt.id ?? null,
    txn,
    reason,
    expected,
    actual,
    priorBill: state?.bill.status ?? null,
    priorPayment: state?.order.payment_status ?? null,
    priorAttempt: state?.attempt.status ?? null,
  };
  if (state && bind.priorBill === "RECONCILIATION_REQUIRED") {
    const previous = await one(
      "SELECT prior_bill,prior_attempt,prior_payment,attempt_id FROM reconciliation_cases c JOIN payment_attempts a ON a.id=c.attempt_id WHERE a.bill_id=$id AND c.status='OPEN' ORDER BY c.id LIMIT 1 FOR UPDATE",
      state.bill,
      t,
    );
    if (previous) {
      bind.priorBill = previous.prior_bill;
      bind.priorPayment = previous.prior_payment;
      if (previous.attempt_id === bind.id)
        bind.priorAttempt = previous.prior_attempt;
    }
  }
  await query(
    "INSERT INTO reconciliation_cases(store_id,attempt_id,transaction_id,reason,expected_vnd,actual_vnd,prior_bill,prior_payment,prior_attempt) VALUES($store,$id,$txn,$reason,$expected,$actual,$priorBill,$priorPayment,$priorAttempt)",
    bind,
    t,
  );
  if (!state) return;
  const { attempt, bill, order } = state;
  await query(
    "UPDATE payment_attempts SET status='RECONCILIATION_REQUIRED',version=version+1 WHERE id=$id",
    attempt,
    t,
  );
  await query(
    "UPDATE bills SET status='RECONCILIATION_REQUIRED',version=version+1 WHERE id=$id",
    bill,
    t,
  );
  await query(
    "UPDATE orders SET payment_status='RECONCILIATION_REQUIRED' WHERE id=$id",
    order,
    t,
  );
  await touch(t, ctx, order);
  await emit(t, ctx, "payment.updated", bill.id, bill.version + 1, {
    status: "RECONCILIATION_REQUIRED",
  });
}
async function apply(t, ctx, state, linkId, raw) {
  const data = transfer.parse(raw);
  const ref = data.reference,
    amount = data.amount;
  const existing = await one(
    "SELECT id,amount_vnd,attempt_id FROM payment_transactions WHERE provider='PAYOS' AND external_ref=$ref AND type='CAPTURE' FOR UPDATE",
    { ref },
    t,
  );
  if (existing) {
    if (
      Number(existing.amount_vnd) !== amount ||
      existing.attempt_id !== (state?.attempt.id ?? null)
    )
      await issue(
        t,
        ctx,
        state,
        null,
        "REFERENCE_CONFLICT",
        Number(existing.amount_vnd),
        amount,
      );
    return;
  }
  const at = z
    .date()
    .parse(new Date(data.transactionDateTime.replace(" ", "T") + "+07:00"));
  const txn = await capture(t, ctx, {
    attempt: state?.attempt.id ?? null,
    provider: "PAYOS",
    ref,
    amount,
    at,
    actor: null,
    shift: state?.attempt.shift_id ?? null,
    status: state ? "VERIFIED" : "UNMATCHED",
  });
  if (!state)
    return issue(t, ctx, null, txn, "UNKNOWN_REFERENCE", null, amount);
  const { attempt: a, bill, order } = state;
  const paid = await one(
    "SELECT COALESCE(SUM(amount_vnd),0) amount FROM payment_transactions WHERE attempt_id=$id AND type='CAPTURE' FOR UPDATE",
    a,
    t,
  );
  const total = Number(paid.amount),
    expected = Number(a.amount_vnd);
  let reason;
  if (a.provider_link_id && a.provider_link_id !== linkId)
    reason = "LINK_MISMATCH";
  else if (
    !["PENDING", "CREATING", "PARTIAL"].includes(a.status) ||
    bill.status !== "LOCKED" ||
    at.getTime() > new Date(a.expires_at).getTime()
  )
    reason = "LATE_OR_CLOSED";
  else if (!["PARTIAL", "UNPAID"].includes(order.payment_status))
    reason = "ORDER_BLOCKED";
  else if (total > expected || amount > (await outstanding(t, bill)))
    reason = "OVERPAYMENT";
  if (reason) return issue(t, ctx, state, txn, reason, expected, total);
  await query(
    "UPDATE payment_attempts SET status=$status,version=version+1,provider_link_id=$linkId WHERE id=$id",
    { id: a.id, status: total === expected ? "PAID" : "PARTIAL", linkId },
    t,
  );
  await credit(t, ctx, order, bill, txn, amount);
}
export async function webhook(provider, ctx, body, storageKey) {
  const data = await configured(provider).verifyWebhook(body);
  const raw = JSON.stringify(body);
  const bind = {
    store: ctx.store,
    key: hash(body.signature),
    digest: hash(raw),
    encrypted: encrypt(raw, storageKey),
    code: data.orderCode,
  };
  return transaction(async (t) => {
    const info = await one(
      "SELECT id FROM payment_attempts WHERE store_id=$store AND provider='PAYOS' AND provider_order_code=$code",
      bind,
      t,
    );
    const state = info ? await load(t, ctx, info.id) : null;
    bind.id = info?.id ?? null;
    await query(
      "INSERT INTO webhook_events(store_id,provider,event_key,payload_hash,payload_encrypted,signature_valid,attempt_id,status) VALUES($store,'PAYOS',$key,$digest,$encrypted,1,$id,'RECEIVED') ON DUPLICATE KEY UPDATE id=id",
      bind,
      t,
    );
    const row = await one(
      "SELECT status FROM webhook_events WHERE provider='PAYOS' AND event_key=$key FOR UPDATE",
      bind,
      t,
    );
    if (row.status !== "RECEIVED") return;
    let status = "IGNORED";
    if (data.code === "00" && data.currency === "VND" && data.paymentLinkId) {
      await apply(t, ctx, state, data.paymentLinkId, data);
      status = state ? "APPLIED" : "UNMATCHED";
    } else if (data.code === "00")
      await issue(
        t,
        ctx,
        state,
        null,
        "INVALID_CURRENCY_OR_LINK",
        null,
        data.amount,
      );
    await query(
      "UPDATE webhook_events SET status=$status WHERE provider='PAYOS' AND event_key=$key",
      { ...bind, status },
      t,
    );
  });
}
export async function sync(ctx, id, data) {
  await transaction(async (t) => {
    let state = await load(t, ctx, id);
    const a = state.attempt;
    conflict(data.orderCode === Number(a.provider_order_code));
    if (
      data.amount !== Number(a.amount_vnd) ||
      (a.provider_link_id && data.linkId !== a.provider_link_id)
    )
      return issue(
        t,
        ctx,
        state,
        null,
        "PROVIDER_MISMATCH",
        a.amount_vnd,
        data.amount,
      );
    for (const row of data.transactions) {
      await apply(t, ctx, state, data.linkId, row);
      state = await load(t, ctx, id);
    }
    const current = state.attempt;
    if (current.status === "RECONCILIATION_REQUIRED") return;
    const captured = await one(
      "SELECT COALESCE(SUM(amount_vnd),0) amount FROM payment_transactions WHERE attempt_id=$id AND type='CAPTURE' FOR UPDATE",
      a,
      t,
    );
    if (
      data.amountPaid > Number(captured.amount) ||
      (data.status === "PAID" && Number(captured.amount) < Number(a.amount_vnd))
    )
      return issue(
        t,
        ctx,
        state,
        null,
        "MISSING_TRANSFER",
        a.amount_vnd,
        data.amountPaid,
      );
    if (
      ["CANCELLED", "EXPIRED", "FAILED"].includes(data.status) &&
      ["PENDING", "PARTIAL", "CREATING"].includes(current.status)
    ) {
      await query(
        "UPDATE payment_attempts SET status=$status,version=version+1 WHERE id=$id",
        { id, status: data.status },
        t,
      );
      await emit(t, ctx, "payment.updated", state.bill.id, state.bill.version, {
        attemptId: id,
        status: data.status,
      });
    }
  });
}

export async function escalate(ctx, id, reason, daily = false) {
  return transaction(async (t) => {
    const state = await load(t, ctx, id);
    if (
      daily ||
      ["CREATING", "PARTIAL", "PENDING"].includes(state.attempt.status)
    )
      await issue(t, ctx, state, null, reason, state.attempt.amount_vnd, null);
  });
}
