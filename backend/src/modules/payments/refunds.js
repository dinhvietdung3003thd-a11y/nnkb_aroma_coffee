import { reverse } from "../people/loyalty.js";
import { z } from "zod";
import { record, found, conflict } from "../catalog/service.js";
import { id, requireValue as check } from "../auth/validator.js";
import { one, query } from "../auth/repository.js";
import { emit, lastId } from "../orders/events.js";
import { fingerprint } from "./ledger.js";
import { lockBill, touch } from "./bills.js";
import { revision } from "./bills.js";
const reason = z.string().trim().min(3).max(500);
const request = z.strictObject({
  billId: id,
  amountVnd: z.number().int().positive(),
  reason,
});
const complete = revision.extend({
  reference: z.string().trim().min(4).max(120),
  proof: z.string().trim().min(5).max(255),
  shiftId: id.optional(),
});
async function status(t, ctx, order, bill, kind) {
  const pending = await one(
    "SELECT r.id FROM refunds r JOIN bills b ON b.id=r.bill_id WHERE b.order_id=$id AND r.status IN ('REQUESTED','APPROVED','PENDING') LIMIT 1 FOR UPDATE",
    order,
    t,
  );
  const refunded = await one(
    "SELECT SUM(r.amount_vnd) amount FROM refunds r JOIN bills b ON b.id=r.bill_id WHERE b.order_id=$id AND r.status='COMPLETED' FOR UPDATE",
    order,
    t,
  );
  const value = Number(refunded.amount);
  const status = pending
    ? "REFUND_PENDING"
    : !value
      ? "PAID"
      : value === Number(order.total_vnd)
        ? "REFUNDED"
        : "PARTIALLY_REFUNDED";
  await query(
    "UPDATE orders SET payment_status=$status WHERE id=$id",
    { id: order.id, status },
    t,
  );
  await touch(t, ctx, order);
  await emit(t, ctx, "payment.updated", bill.id, order.version + 1, {
    orderId: order.id,
    status,
    kind,
  });
}
export async function requestRefund(t, ctx, key, data, retry) {
  const { order, bill } = await lockBill(t, ctx, data.billId);
  conflict(
    bill.status === "PAID" &&
      ["PAID", "PARTIALLY_REFUNDED", "REFUND_PENDING"].includes(
        order.payment_status,
      ),
  );
  const bind = {
    ...ctx,
    ...data,
    key,
    hash: fingerprint(ctx, retry, "refund"),
  };
  const payment = await one(
    "SELECT a.allocated_vnd FROM payment_transactions p JOIN payment_allocations a ON a.transaction_id=p.id WHERE p.store_id=$store AND p.id=$key AND p.type='CAPTURE' AND a.bill_id=$billId FOR UPDATE",
    bind,
    t,
  );
  found(payment);
  const previous = await one(
    "SELECT COALESCE(SUM(amount_vnd),0) amount FROM refunds WHERE original_transaction_id=$key AND bill_id=$billId AND status NOT IN ('FAILED','REJECTED') FOR UPDATE",
    bind,
    t,
  );
  conflict(
    data.amountVnd <= Number(payment.allocated_vnd) - Number(previous.amount),
  );
  await query(
    "INSERT INTO refunds(store_id,original_transaction_id,bill_id,amount_vnd,reason,requested_by,status,idempotency_key) VALUES($store,$key,$billId,$amountVnd,$reason,$actor,'REQUESTED',$hash)",
    bind,
    t,
  );
  const refund = await lastId(t);
  await status(t, ctx, order, bill, "REQUESTED");
  await record(ctx, t, "refund", refund, "request", null, {
    ...data,
    transaction: key,
  });
  return { id: refund, status: "REQUESTED", version: 1 };
}
export async function progress(t, ctx, key, data, op) {
  const bind = { ...ctx, ...data, key };
  const info = await one(
    "SELECT bill_id FROM refunds WHERE store_id=$store AND id=$key",
    bind,
    t,
  );
  found(info);
  const { order, bill } = await lockBill(t, ctx, info.bill_id);
  conflict(order.payment_status === "REFUND_PENDING" && bill.status === "PAID");
  const r = await one(
    "SELECT r.*,p.provider FROM refunds r JOIN payment_transactions p ON p.id=r.original_transaction_id WHERE r.id=$key FOR UPDATE",
    bind,
    t,
  );
  conflict(r.version === data.version);
  let state;
  if (op === "approve") {
    conflict(r.status === "REQUESTED");
    check(
      ctx.actor !== r.requested_by,
      403,
      "SEPARATION",
      "Cần người duyệt độc lập",
    );
    state = data.reject ? "REJECTED" : "APPROVED";
    await query(
      "UPDATE refunds SET status=$state,approved_by=$actor,version=version+1 WHERE id=$key",
      { ...bind, state },
      t,
    );
  } else {
    conflict(r.status === "APPROVED");
    if (r.provider === "CASH")
      conflict(
        data.shiftId &&
          (await one(
            "SELECT id FROM shifts WHERE id=$shiftId AND employee_id=$actor AND store_id=$store AND status='OPEN' FOR UPDATE",
            bind,
            t,
          )),
      );
    state = "COMPLETED";
    await query(
      "INSERT INTO payment_transactions(store_id,provider,type,amount_vnd,external_ref,status,actor_id,proof_ref,shift_id) VALUES($store,$provider,'REFUND',$amount,$reference,'VERIFIED',$actor,$proof,$shift)",
      {
        ...bind,
        provider: r.provider,
        amount: r.amount_vnd,
        shift: r.provider === "CASH" ? data.shiftId : null,
      },
      t,
    );
    const txn = await lastId(t);
    await query(
      "INSERT INTO payment_allocations(store_id,transaction_id,bill_id,allocated_vnd) VALUES($store,$txn,$bill,$amount)",
      { ...bind, txn, bill: bill.id, amount: r.amount_vnd },
      t,
    );
    await query(
      "UPDATE refunds SET status='COMPLETED',provider_ref=$reference,version=version+1 WHERE id=$key",
      bind,
      t,
    );
  }
  if (state === "COMPLETED") await reverse(t, ctx, order, key);
  await status(t, ctx, order, bill, state);
  await record(
    ctx,
    t,
    "refund",
    key,
    op,
    { status: r.status },
    { status: state, reason: data.reason, reference: data.reference },
  );
  return { id: key, status: state, version: r.version + 1 };
}
export function refunds(r, access, post) {
  post("/payments/:id/refunds", request, requestRefund, "payment.refund");
  post(
    "/refunds/:id/approve",
    revision.extend({ reject: z.boolean().default(false), reason }),
    (t, c, k, d) => progress(t, c, k, d, "approve"),
    "payment.refund",
  );
  post(
    "/refunds/:id/complete-manual",
    complete,
    (t, c, k, d) => progress(t, c, k, d, "complete"),
    "payment.refund",
  );
  for (const [name, sql] of Object.entries({
    payments:
      "SELECT p.id,p.external_ref reference,p.provider,p.type,p.amount_vnd amount,p.status,p.occurred_at occurredAt,a.bill_id billId FROM payment_transactions p LEFT JOIN payment_allocations a ON a.transaction_id=p.id WHERE p.store_id=$store",
    refunds:
      "SELECT p.id,p.version,p.status,p.amount_vnd amount,p.reason,p.requested_by requestedBy,p.bill_id billId,p.original_transaction_id paymentId FROM refunds p WHERE p.store_id=$store",
    "reconciliation-cases":
      "SELECT p.id,p.version,p.status,p.attempt_id attemptId,p.transaction_id transactionId,p.expected_vnd expected,p.actual_vnd actual,p.reason,p.created_at createdAt,a.provider_order_code code,a.provider_link_id linkId FROM reconciliation_cases p LEFT JOIN payment_attempts a ON a.id=p.attempt_id WHERE p.store_id=$store",
  })) {
    const permission =
      name === "refunds" ? "payment.refund" : "payment.reconcile";
    r.get("/" + name, access(permission), async (req, res) => {
      const f = z
        .strictObject({ date: z.iso.date().optional(), before: id.optional() })
        .parse(req.query);
      const field = name === "payments" ? "p.occurred_at" : "p.created_at";
      res.ok(
        await query(
          sql +
            (f.date
              ? " AND " +
                field +
                ">=DATE_SUB($date, INTERVAL 7 HOUR) AND " +
                field +
                "<DATE_ADD($date, INTERVAL 17 HOUR)"
              : "") +
            (f.before ? " AND p.id<$before" : "") +
            " ORDER BY p.id DESC LIMIT 100",
          { store: req.ctx.store, ...f },
        ),
      );
    });
    r.get("/" + name + "/:id", access(permission), async (req, res) => {
      const row = await one(sql + " AND p.id=$key", {
        store: req.ctx.store,
        key: id.parse(req.params.id),
      });
      found(row);
      res.ok(row);
    });
  }
}
