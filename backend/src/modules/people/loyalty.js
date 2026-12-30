import { randomUUID } from "node:crypto";
import { query, one } from "../auth/repository.js";
import { found, conflict } from "../catalog/service.js";
import { lastId } from "../orders/events.js";
export async function enroll(t, ctx, name, userId = null) {
  const base = await one(
    "SELECT id FROM loyalty_tiers WHERE store_id=$store AND min_spend_vnd=0",
    ctx,
    t,
  );
  found(base);
  await query(
    "INSERT INTO customers(store_id,user_id,code,name,tier_id) VALUES($store,$userId,$code,$name,$tier)",
    {
      store: ctx.store,
      userId,
      name,
      code: "KH-" + randomUUID(),
      tier: base.id,
    },
    t,
  );
  return lastId(t);
}
export async function member(t, store, id) {
  const c = await one(
    "SELECT c.*,l.code tier,l.benefit_json benefit FROM customers c JOIN loyalty_tiers l ON l.id=c.tier_id WHERE c.store_id=$store AND c.id=$id FOR UPDATE",
    { store, id },
    t,
  );
  found(c);
  return c;
}
export async function postPoints(t, ctx, id, entry) {
  const row = await member(t, ctx.store, id);
  const bind = {
    store: ctx.store,
    id,
    actor: ctx.actor ?? null,
    order: null,
    refund: null,
    spend: 0,
    ...entry,
  };
  if (
    await one(
      "SELECT id FROM loyalty_transactions WHERE store_id=$store AND event_key=$event FOR UPDATE",
      bind,
      t,
    )
  )
    return;
  const spend = BigInt(row.spend_vnd) + BigInt(bind.spend),
    points = BigInt(row.points) + BigInt(bind.delta);
  conflict(spend >= 0n && points >= 0n);
  const tier = await one(
    "SELECT id FROM loyalty_tiers WHERE store_id=$store AND min_spend_vnd<=$spend ORDER BY min_spend_vnd DESC LIMIT 1",
    { store: ctx.store, spend: String(spend) },
    t,
  );
  found(tier);
  await query(
    "INSERT INTO loyalty_transactions(store_id,customer_id,order_id,refund_id,actor_id,points_delta,spend_delta,type,event_key,reason) VALUES($store,$id,$order,$refund,$actor,$delta,$spend,$type,$event,$reason)",
    bind,
    t,
  );
  await query(
    "UPDATE customers SET spend_vnd=$amount,points=$points,tier_id=$tier,version=version+1 WHERE store_id=$store AND id=$id",
    { ...bind, amount: String(spend), points: String(points), tier: tier.id },
    t,
  );
}
export async function earn(t, ctx, o) {
  if (!o.customer_id) return;
  conflict(o.status === "COMPLETED" && o.payment_status === "PAID");
  const tier =
    o.loyalty_snapshot ?? (await member(t, ctx.store, o.customer_id));
  const rate = tier.benefit.vndPerPoint;
  await postPoints(t, ctx, o.customer_id, {
    order: o.id,
    type: "EARN",
    spend: o.total_vnd,
    delta: String(BigInt(o.total_vnd) / BigInt(rate)),
    event: "EARN:" + o.id,
    reason: "Hoàn tất " + o.code,
  });
}
export async function reverse(t, ctx, o, refund) {
  if (!o.customer_id) return;
  const bind = { order: o.id, refund };
  const original = await one(
    "SELECT points_delta FROM loyalty_transactions WHERE order_id=$order AND type='EARN' FOR UPDATE",
    bind,
    t,
  );
  if (!original) return;
  const previous = await one(
    "SELECT COALESCE(SUM(-spend_delta),0) amount,COALESCE(SUM(-points_delta),0) points FROM loyalty_transactions WHERE order_id=$order AND type='REVERSE' FOR UPDATE",
    bind,
    t,
  );
  const row = await one(
    "SELECT amount_vnd FROM refunds WHERE id=$refund AND status='COMPLETED' FOR UPDATE",
    bind,
    t,
  );
  found(row);
  const total = BigInt(o.total_vnd),
    remaining = total - BigInt(previous.amount) - BigInt(row.amount_vnd);
  const rate = BigInt(o.loyalty_snapshot?.benefit.vndPerPoint ?? 10000);
  const delta =
    remaining / rate - BigInt(original.points_delta) + BigInt(previous.points);
  await postPoints(t, ctx, o.customer_id, {
    ...bind,
    event: "REFUND:" + refund,
    type: "REVERSE",
    spend: "-" + row.amount_vnd,
    delta: String(delta),
    reason: "Hoàn tiền " + o.code,
  });
}
