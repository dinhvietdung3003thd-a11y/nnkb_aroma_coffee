import { selection, price, freeze, release } from "../people/promo.js";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { query, one } from "../auth/repository.js";
import { id, requireValue as check } from "../auth/validator.js";
import { record, found, conflict } from "../catalog/service.js";
import { locked } from "../orders/service.js";
import { emit, lastId } from "../orders/events.js";
const amount = z.number().int().positive();
export const revision = z.strictObject({ version: amount });
const benefits = revision.extend({
  ...selection,
  expectedTotal: amount.optional(),
});
export const splitInput = z.union([
  benefits.extend({ amounts: z.array(amount).min(1).max(50) }),
  benefits.extend({
    groups: z
      .array(
        z
          .array(z.strictObject({ itemId: id, qty: amount }))
          .min(1)
          .max(100),
      )
      .min(1)
      .max(50),
  }),
]);
function valid(value) {
  check(value, 422, "BILL_SUM", "Phân bổ phải khớp toàn bộ đơn hàng");
}
const sum = (rows) => rows.reduce((s, n) => s + n, 0);
const share = (total, part, whole) =>
  Number((BigInt(total) * BigInt(part)) / BigInt(whole));
export function allocate(lines, total, input) {
  const pool = new Map(
    lines.map((r) => [
      r.id,
      {
        qty: r.qty,
        remaining: r.qty,
        net: Number(r.unit_price_vnd) * r.qty - Number(r.discount_vnd),
        balance: Number(r.unit_price_vnd) * r.qty - Number(r.discount_vnd),
      },
    ]),
  );
  valid(
    Number.isSafeInteger(total) &&
      total > 0 &&
      sum([...pool.values()].map((p) => p.net)) === total,
  );
  let outstanding = total;
  const parts = input.amounts ?? input.groups;
  if (input.amounts) valid(sum(parts) === total);
  const bills = parts.map((part) => {
    const rows = [];
    if (input.groups) {
      const used = new Set();
      for (const { itemId, qty } of part) {
        const p = pool.get(itemId);
        valid(p && qty <= p.remaining && !used.has(itemId));
        used.add(itemId);
        p.remaining -= qty;
        const value = p.balance - share(p.net, p.remaining, p.qty);
        p.balance -= value;
        rows.push({ itemId, qty, value });
      }
    } else {
      // Sequential proportional allocation keeps both row and column sums exact.
      let cumulative = 0,
        assigned = 0;
      for (const [itemId, p] of pool) {
        cumulative += p.balance;
        const value = share(part, cumulative, outstanding) - assigned;
        assigned += value;
        p.balance -= value;
        if (value) rows.push({ itemId, qty: null, value });
      }
    }
    const due = sum(rows.map((r) => r.value));
    valid(due > 0 && due <= outstanding);
    outstanding -= due;
    return { due, rows };
  });
  valid(
    !outstanding &&
      [...pool.values()].every(
        (p) => p.balance === 0 && (!input.groups || !p.remaining),
      ),
  );
  return bills;
}
export async function list(ctx, key, t) {
  const bind = { store: ctx.store, key };
  found(
    await one(
      "SELECT id FROM orders WHERE store_id=$store AND id=$key",
      bind,
      t,
    ),
  );
  return query(
    "SELECT b.id,b.code,b.version,b.status,b.total_vnd total,b.locked_at lockedAt,(SELECT id FROM invoices WHERE bill_id=b.id) invoiceId,(SELECT id FROM payment_attempts WHERE active_bill=b.id AND provider='PAYOS') attemptId,COALESCE((SELECT SUM(a.allocated_vnd) FROM payment_allocations a JOIN payment_transactions p ON p.id=a.transaction_id WHERE a.bill_id=b.id AND p.type='CAPTURE'),0) paid FROM bills b WHERE b.store_id=$store AND b.order_id=$key AND b.status<>'VOID' ORDER BY b.id",
    bind,
    t,
  );
}
export async function touch(t, ctx, o) {
  await query(
    "UPDATE orders SET version=version+1 WHERE id=$id",
    { id: o.id },
    t,
  );
  await emit(t, ctx, "order.updated", o.id, o.version + 1);
}
export async function split(t, ctx, key, data) {
  const o = await locked(t, ctx, key);
  if (o.status !== "SERVED") {
    const policy = await one(
      "SELECT value_json policy FROM system_settings WHERE store_id=$store AND `key`='checkout' FOR SHARE",
      { store: ctx.store },
      t,
    );
    check(
      policy?.policy.prepay === true,
      409,
      "PREPAY_DISABLED",
      "Chỉ thu tiền sau khi phục vụ",
    );
  }
  conflict(
    o.version === data.version &&
      o.payment_status === "UNPAID" &&
      !["CANCELLED", "PENDING", "COMPLETED"].includes(o.status),
  );
  const bind = { store: ctx.store, key };
  const current = await query(
    "SELECT id,status FROM bills WHERE store_id=$store AND order_id=$key AND status<>'VOID' ORDER BY id FOR UPDATE",
    bind,
    t,
  );
  conflict(current.every((b) => b.status === "OPEN"));
  const quote = await price(t, ctx, o, data, true);
  const lines = await query(
    "SELECT id,qty,unit_price_vnd,discount_vnd FROM order_items WHERE order_id=$key AND status<>'CANCELLED' ORDER BY id FOR UPDATE",
    bind,
    t,
  );
  const parts = allocate(lines, quote.total, data);
  for (const bill of current)
    await query(
      "UPDATE bills SET status='VOID',version=version+1 WHERE id=$id",
      bill,
      t,
    );
  for (const p of parts) {
    await query(
      "INSERT INTO bills(store_id,order_id,code,total_vnd) VALUES($store,$key,$code,$due)",
      { ...bind, code: "B-" + randomUUID(), due: p.due },
      t,
    );
    const bill = await lastId(t);
    for (const row of p.rows)
      await query(
        "INSERT INTO bill_items(store_id,bill_id,order_item_id,allocated_qty,allocated_amount_vnd) VALUES($store,$bill,$itemId,$qty,$value)",
        { store: ctx.store, bill, ...row },
        t,
      );
  }
  await touch(t, ctx, o);
  const result = await list(ctx, key, t);
  await record(ctx, t, "order", key, "split", current, result);
  return result;
}
export async function lockBill(t, ctx, key) {
  const bind = { store: ctx.store, key };
  const info = await one(
    "SELECT order_id FROM bills WHERE store_id=$store AND id=$key",
    bind,
    t,
  );
  found(info);
  const order = await locked(t, ctx, info.order_id);
  const bill = await one(
    "SELECT * FROM bills WHERE store_id=$store AND id=$key FOR UPDATE",
    bind,
    t,
  );
  return { order, bill };
}
export async function changeBill(t, ctx, key, op, data) {
  const { order, bill } = await lockBill(t, ctx, key);
  conflict(
    bill.version === data.version && ["OPEN", "LOCKED"].includes(bill.status),
  );
  if (op === "lock") {
    conflict(bill.status === "OPEN");
    await freeze(t, order.id);
    await query(
      "UPDATE bills SET status='LOCKED',locked_at=UTC_TIMESTAMP(6),version=version+1 WHERE id=$key",
      { key },
      t,
    );
  } else {
    const rows = await query(
      "SELECT id,status FROM bills WHERE order_id=$id AND status<>'VOID' ORDER BY id FOR UPDATE",
      { id: order.id },
      t,
    );
    conflict(
      order.payment_status === "UNPAID" &&
        rows.every((b) => ["OPEN", "LOCKED"].includes(b.status)),
    );
    for (const row of rows) {
      conflict(
        !(await one(
          "SELECT id FROM payment_attempts WHERE bill_id=$id AND status NOT IN ('FAILED','CANCELLED','EXPIRED') LIMIT 1 FOR UPDATE",
          row,
          t,
        )),
      );
      await query(
        "UPDATE bills SET status='VOID',version=version+1 WHERE id=$id",
        row,
        t,
      );
    }
  }
  if (op === "void") await release(t, order.id);
  await touch(t, ctx, order);
  await record(ctx, t, "bill", key, op, { status: bill.status }, data);
  return list(ctx, order.id, t);
}
