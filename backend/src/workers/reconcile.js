import { randomUUID } from "node:crypto";
import { z } from "zod";
import { one, query, transaction } from "../modules/auth/repository.js";
import { sync, escalate } from "../modules/payments/evidence.js";
import { payos, configured } from "../modules/payments/payos.js";
export async function poll(provider, limit = 18, target = null) {
  const row = await transaction(async (t) => {
    const due = await one(
      "SELECT * FROM payment_attempts WHERE ($target IS NULL OR id=$target) AND provider='PAYOS' AND status IN ('PENDING','PARTIAL','CREATING') AND (next_poll_at<=UTC_TIMESTAMP() OR (next_poll_at IS NULL AND created_at<UTC_TIMESTAMP()-INTERVAL 1 MINUTE)) ORDER BY next_poll_at,id LIMIT 1 FOR UPDATE SKIP LOCKED",
      { target },
      t,
    );
    if (due) {
      const delay = Math.min(120, 10 * 2 ** Math.min(5, due.poll_count));
      await query(
        "UPDATE payment_attempts SET poll_count=poll_count+1,next_poll_at=TIMESTAMPADD(SECOND,$delay,UTC_TIMESTAMP()) WHERE id=$id",
        { id: due.id, delay },
        t,
      );
      return due;
    }
    const daily = await one(
      "SELECT * FROM payment_attempts WHERE ($target IS NULL OR id=$target) AND provider='PAYOS' AND status IN ('PAID','CANCELLED','EXPIRED') AND created_at>=UTC_DATE()-INTERVAL 1 DAY AND created_at<UTC_DATE() AND (checked_on IS NULL OR checked_on<UTC_DATE()) ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED",
      { target },
      t,
    );
    if (daily)
      await query(
        "UPDATE payment_attempts SET checked_on=UTC_DATE() WHERE id=$id",
        daily,
        t,
      );
    return daily ? { ...daily, daily: true } : null;
  });
  if (!row) return false;
  const ctx = { store: row.store_id, requestId: randomUUID() };
  try {
    const report = await provider.getPaymentStatus(
      Number(row.provider_order_code),
    );
    await sync(ctx, row.id, report);
  } catch {
    if (row.daily) await escalate(ctx, row.id, "DAILY_CHECK_FAILED", true);
    else if (row.poll_count + 1 >= limit)
      await escalate(ctx, row.id, "PROVIDER_UNAVAILABLE");
    return true;
  }
  if (!row.daily && row.poll_count + 1 >= limit)
    await escalate(ctx, row.id, "POLL_LIMIT");
  return true;
}
export function startReconciliation(env) {
  if (env.PAYMENT_PAYOS !== "true") return () => {};
  const provider = configured(payos(env));
  const limit = z.coerce
    .number()
    .int()
    .min(2)
    .max(200)
    .parse(env.PAYOS_POLL_LIMIT ?? 18);
  let stopped = false,
    timer;
  async function run() {
    let delay = 3000;
    try {
      if (await poll(provider, limit)) delay = 250;
    } catch {
      console.error("Payment reconciliation unavailable");
    }
    if (!stopped) timer = setTimeout(run, delay);
  }
  run();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
