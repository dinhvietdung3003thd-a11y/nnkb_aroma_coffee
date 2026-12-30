import { consume } from "../people/promo.js";
import { randomUUID, createHash } from "node:crypto";
import { one, query } from "../auth/repository.js";
import { conflict } from "../catalog/service.js";
import { lastId, emit } from "../orders/events.js";
import { touch } from "./bills.js";
export const fingerprint = (ctx, key, provider) =>
  createHash("sha256")
    .update(
      JSON.stringify([ctx.store, ctx.jti ?? ctx.actor, key.trim(), provider]),
    )
    .digest("hex");
export async function outstanding(t, bill) {
  const allocations = await query(
    "SELECT allocated_vnd FROM payment_allocations WHERE bill_id=$id ORDER BY id FOR UPDATE",
    { id: bill.id },
    t,
  );
  return (
    Number(bill.total_vnd) -
    allocations.reduce((s, r) => s + Number(r.allocated_vnd), 0)
  );
}
export async function payable(t, order, bill, version) {
  conflict(
    ["UNPAID", "PARTIAL"].includes(order.payment_status) &&
      bill.status === "LOCKED" &&
      bill.version === version,
  );
  conflict(
    !(await one(
      "SELECT id FROM payment_attempts WHERE active_bill=$id FOR UPDATE",
      { id: bill.id },
      t,
    )),
  );
  const due = await outstanding(t, bill);
  conflict(due > 0);
  return due;
}
async function issue(t, ctx, bill, order) {
  const bind = { store: ctx.store, bill: bill.id };
  const items = await query(
    "SELECT i.product_snapshot_json snapshot,a.allocated_qty qty,a.allocated_amount_vnd amount FROM bill_items a JOIN order_items i ON i.id=a.order_item_id WHERE a.bill_id=$bill ORDER BY i.id",
    bind,
    t,
  );
  const payments = await query(
    "SELECT p.provider,a.allocated_vnd amount FROM payment_allocations a JOIN payment_transactions p ON p.id=a.transaction_id WHERE a.bill_id=$bill ORDER BY p.id FOR UPDATE",
    bind,
    t,
  );
  const shop = await one("SELECT name FROM stores WHERE id=$store", bind, t);
  const snapshot = JSON.stringify({
    shop,
    items,
    payments,
    orderCode: order.code,
    billCode: bill.code,
  });
  await query(
    "INSERT INTO invoices(store_id,bill_id,invoice_no,total_vnd,snapshot_json) VALUES($store,$bill,$code,$amount,$snapshot)",
    { ...bind, code: "HD-" + randomUUID(), amount: bill.total_vnd, snapshot },
    t,
  );
  const id = await lastId(t);
  await emit(t, ctx, "invoice.issued", id, 1, { billId: bill.id });
  return id;
}
export async function capture(t, ctx, entry) {
  const bind = {
    actor: ctx.actor ?? null,
    shift: null,
    proof: null,
    at: null,
    status: "VERIFIED",
    ...entry,
    store: ctx.store,
  };
  await query(
    "INSERT INTO payment_transactions(store_id,attempt_id,provider,external_ref,type,amount_vnd,status,actor_id,shift_id,proof_ref,occurred_at) VALUES($store,$attempt,$provider,$ref,'CAPTURE',$amount,$status,$actor,$shift,$proof,COALESCE($at,UTC_TIMESTAMP(6)))",
    bind,
    t,
  );
  return lastId(t);
}
export async function credit(t, ctx, order, bill, txn, amount) {
  const due = await outstanding(t, bill);
  conflict(amount > 0 && amount <= due && bill.status === "LOCKED");
  const bind = { store: ctx.store, bill: bill.id, txn, amount };
  await query(
    "INSERT INTO payment_allocations(store_id,transaction_id,bill_id,allocated_vnd) VALUES($store,$txn,$bill,$amount)",
    bind,
    t,
  );
  const paid = amount === due;
  await query(
    "UPDATE bills SET status=$status,version=version+1 WHERE id=$bill",
    { ...bind, status: paid ? "PAID" : "LOCKED" },
    t,
  );
  const other = await one(
    "SELECT id FROM bills WHERE order_id=$order AND status NOT IN ('PAID','VOID') LIMIT 1 FOR UPDATE",
    { order: order.id },
    t,
  );
  const status = other ? "PARTIAL" : "PAID";
  await query(
    "UPDATE orders SET payment_status=$status WHERE id=$id",
    { id: order.id, status },
    t,
  );
  if (status === "PAID") await consume(t, order.id);
  await touch(t, ctx, order);
  const invoiceId = paid ? await issue(t, ctx, bill, order) : null;
  await emit(t, ctx, "payment.updated", bill.id, bill.version + 1, {
    status,
    orderId: order.id,
  });
  return {
    transactionId: txn,
    invoiceId,
    status,
    applied: amount,
    remaining: due - amount,
  };
}
