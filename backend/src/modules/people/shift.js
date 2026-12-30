import { enqueue } from "../notifications/dispatch.js";
import { one, query } from "../auth/repository.js";
import { record, found, conflict } from "../catalog/service.js";
import { fingerprint } from "../payments/ledger.js";
export async function active(t, ctx, shift) {
  const row = await one(
    "SELECT s.* FROM shifts s JOIN employees e ON e.user_id=s.employee_id AND e.status='ACTIVE' WHERE s.store_id=$store AND s.employee_id=$actor AND s.status='OPEN' FOR UPDATE",
    ctx,
    t,
  );
  conflict(row && (!shift || row.id === shift));
  return row;
}
export async function cashMovement(t, ctx, key, d, retry) {
  const row = await active(t, ctx, key);
  conflict(row.version === d.version);
  await query(
    "INSERT INTO cash_movements(store_id,shift_id,actor_id,type,amount_vnd,reason,event_key) VALUES($store,$key,$actor,$type,$amount,$reason,$event)",
    { ...ctx, key, ...d, event: fingerprint(ctx, retry, "movement") },
    t,
  );
  await query("UPDATE shifts SET version=version+1 WHERE id=$key", { key }, t);
  await record(ctx, t, "shift", key, "movement", null, d);
  return { version: d.version + 1 };
}
export async function close(t, ctx, key, d) {
  const shift = await active(t, ctx, key);
  conflict(shift.version === d.version);
  conflict(
    !(await one(
      "SELECT id FROM payment_attempts WHERE shift_id=$key AND status IN ('CREATING','PENDING','PARTIAL','RECONCILIATION_REQUIRED') LIMIT 1 FOR UPDATE",
      { key },
      t,
    )),
  );
  const sales = await one(
    "SELECT COALESCE(SUM(IF(type='CAPTURE',amount_vnd,-amount_vnd)),0) amount FROM payment_transactions WHERE shift_id=$key AND provider='CASH' AND status='VERIFIED' FOR UPDATE",
    { key },
    t,
  );
  const movement = await one(
    "SELECT COALESCE(SUM(IF(type='IN',amount_vnd,-amount_vnd)),0) amount FROM cash_movements WHERE shift_id=$key FOR UPDATE",
    { key },
    t,
  );
  const expected =
    BigInt(shift.opening_cash) + BigInt(sales.amount) + BigInt(movement.amount);
  const result = {
    expected: String(expected),
    variance: String(BigInt(d.countedCash) - expected),
  };
  await query(
    "UPDATE shifts SET status='CLOSED',ends_at=UTC_TIMESTAMP(6),version=version+1,expected_cash=$expected,counted_cash=$countedCash,variance=$variance,close_note=$reason WHERE id=$key",
    { ...result, ...d, key },
    t,
  );
  await record(ctx, t, "shift", key, "close", null, { ...d, ...result });
  if (result.variance !== "0")
    await enqueue(t, ctx.store, "shift.variance", key);
  return result;
}
export async function review(t, ctx, key, d) {
  const row = await one(
    "SELECT * FROM shifts WHERE store_id=$store AND id=$key FOR UPDATE",
    { ...ctx, key },
    t,
  );
  found(row);
  conflict(
    row.status === "CLOSED" &&
      row.version === d.version &&
      row.employee_id !== ctx.actor,
  );
  await query(
    "UPDATE shifts SET status='REVIEWED',reviewed_by=$actor,review_note=$reason,version=version+1 WHERE id=$key",
    { ...ctx, ...d, key },
    t,
  );
  await record(ctx, t, "shift", key, "review", null, d);
  return { id: key, status: "REVIEWED" };
}
