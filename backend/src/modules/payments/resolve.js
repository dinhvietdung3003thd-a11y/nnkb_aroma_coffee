import { z } from "zod";
import { one, query } from "../auth/repository.js";
import { record, found, conflict } from "../catalog/service.js";
import { lockBill, touch } from "./bills.js";
import { outstanding, credit } from "./ledger.js";
import { revision } from "./bills.js";
import { emit } from "../orders/events.js";
export const resolution = revision.extend({
  action: z.enum(["RETURNED", "APPLY", "RECHECK"]),
  reason: z.string().trim().min(5).max(250),
  reference: z.string().trim().min(4).max(120),
});
export async function resolve(t, ctx, key, data) {
  const bind = { key, ...ctx, ...data };
  const info = await one(
    "SELECT a.bill_id FROM reconciliation_cases c LEFT JOIN payment_attempts a ON a.id=c.attempt_id WHERE c.store_id=$store AND c.id=$key",
    bind,
    t,
  );
  found(info);
  const pair = info.bill_id ? await lockBill(t, ctx, info.bill_id) : null;
  const c = await one(
    "SELECT * FROM reconciliation_cases WHERE store_id=$store AND id=$key FOR UPDATE",
    bind,
    t,
  );
  conflict(c.version === data.version && c.status === "OPEN");
  const txn =
    c.transaction_id &&
    (await one(
      "SELECT * FROM payment_transactions WHERE id=$transaction_id AND type='CAPTURE' AND provider='PAYOS' FOR UPDATE",
      c,
      t,
    ));
  if (txn)
    conflict(
      !(await one(
        "SELECT id FROM payment_allocations WHERE transaction_id=$id FOR UPDATE",
        txn,
        t,
      )),
    );
  if (data.action === "RETURNED") {
    conflict(txn);
    await query(
      "INSERT INTO payment_transactions(store_id,provider,external_ref,type,amount_vnd,status,actor_id,proof_ref) VALUES($store,'PAYOS',$reference,'REFUND',$amount,'VERIFIED',$actor,$reason)",
      { ...bind, amount: txn.amount_vnd },
      t,
    );
  } else if (data.action === "APPLY")
    conflict(
      pair &&
        txn &&
        txn.external_ref === data.reference &&
        c.reason === "LATE_OR_CLOSED",
    );
  else conflict(!txn && pair);
  await query(
    "UPDATE reconciliation_cases SET status='RESOLVED',version=version+1,resolution=$resolution,resolved_by=$actor WHERE id=$key",
    {
      ...bind,
      resolution: [data.action, data.reference, data.reason].join(" · "),
    },
    t,
  );
  if (pair) {
    const { order, bill } = pair;
    const others = await one(
      "SELECT c.id FROM reconciliation_cases c JOIN payment_attempts a ON a.id=c.attempt_id WHERE a.bill_id=$id AND c.status='OPEN' LIMIT 1 FOR UPDATE",
      bill,
      t,
    );
    if (!others) {
      const a = await one(
        "SELECT * FROM payment_attempts WHERE id=$attempt_id FOR UPDATE",
        c,
        t,
      );
      const due = await outstanding(t, bill);
      const replacement = c.prior_bill === "VOID";
      conflict(c.prior_bill && c.prior_attempt);
      const active = await one(
        "SELECT id FROM payment_attempts WHERE active_bill=$id FOR UPDATE",
        bill,
        t,
      );
      const restore = replacement ? "VOID" : due ? "LOCKED" : "PAID";
      if (data.action === "APPLY")
        conflict(
          !replacement &&
            !active &&
            due === Number(txn.amount_vnd) &&
            !["COMPLETED", "CANCELLED"].includes(order.status),
        );
      await query(
        "UPDATE bills SET status=$restore,version=version+1 WHERE id=$id",
        { id: bill.id, restore },
        t,
      );
      const next =
        data.action === "APPLY" || !due
          ? "PAID"
          : data.action === "RETURNED"
            ? "CANCELLED"
            : ["PENDING", "PARTIAL", "CREATING"].includes(c.prior_attempt)
              ? "CREATING"
              : c.prior_attempt;
      await query(
        "UPDATE payment_attempts SET status=$next,poll_count=0,next_poll_at=UTC_TIMESTAMP(),version=version+1 WHERE id=$id",
        { id: a.id, next },
        t,
      );
      if (data.action === "APPLY")
        await credit(
          t,
          ctx,
          order,
          { ...bill, status: "LOCKED", version: bill.version + 1 },
          txn.id,
          due,
        );
      else {
        const rows = await query(
          "SELECT status FROM bills WHERE order_id=$id AND status<>'VOID' FOR UPDATE",
          order,
          t,
        );
        const captured = await one(
          "SELECT SUM(IF(p.type='CAPTURE',a.allocated_vnd,-a.allocated_vnd)) amount FROM payment_allocations a JOIN payment_transactions p ON p.id=a.transaction_id JOIN bills b ON b.id=a.bill_id WHERE b.order_id=$id FOR UPDATE",
          order,
          t,
        );
        const status = [
          "REFUND_PENDING",
          "PARTIALLY_REFUNDED",
          "REFUNDED",
        ].includes(c.prior_payment)
          ? c.prior_payment
          : rows.some((r) => r.status === "RECONCILIATION_REQUIRED")
            ? "RECONCILIATION_REQUIRED"
            : Number(captured.amount) === Number(order.total_vnd)
              ? "PAID"
              : Number(captured.amount) > 0
                ? "PARTIAL"
                : "UNPAID";
        await query(
          "UPDATE orders SET payment_status=$status WHERE id=$id",
          { id: order.id, status },
          t,
        );
        await touch(t, ctx, order);
        await emit(t, ctx, "payment.updated", bill.id, bill.version + 1, {
          status,
        });
      }
    } else conflict(data.action === "RETURNED");
  }
  await record(ctx, t, "reconciliation", key, "resolve", null, data);
  return { id: key, status: "RESOLVED" };
}
