import { record } from "../catalog/service.js";
import { lastId } from "../orders/events.js";
import { z } from "zod";
import { query, one } from "../auth/repository.js";
import { id, requireValue as check } from "../auth/validator.js";
import { conflict, found } from "../catalog/service.js";
import { member } from "./loyalty.js";
const amount = z.number().int().positive();
const code = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{1,48}$/);
export const selection = {
  customerId: id.optional(),
  codes: z
    .array(code)
    .max(5)
    .refine((a) => new Set(a).size === a.length)
    .optional(),
};
const hour = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
export const promotion = z.strictObject({
  code,
  type: z.enum(["FIXED", "PERCENT", "HAPPY_HOUR", "COMBO", "BUY_X_GET_Y"]),
  value: amount,
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime(),
  maxUsage: amount,
  status: z.enum(["ACTIVE", "INACTIVE"]),
  rules: z.strictObject({
    priority: z.number().int().default(0),
    stackable: z.boolean().default(false),
    membersOnly: z.boolean().default(false),
    tierIds: z.array(id).default([]),
    minSpend: z.number().int().nonnegative().default(0),
    cap: amount.optional(),
    perCustomer: amount.optional(),
    products: z.array(id).default([]),
    exclude: z.array(id).default([]),
    buy: amount.optional(),
    get: amount.optional(),
    from: hour.optional(),
    to: hour.optional(),
  }),
});
const eligible = (v) =>
  check(v, 422, "PROMOTION_INVALID", "Mã không áp dụng được hoặc đã hết lượt");
export function validateRules(p) {
  eligible(Date.parse(p.startsAt) < Date.parse(p.endsAt));
  if (["HAPPY_HOUR", "PERCENT", "BUY_X_GET_Y"].includes(p.type))
    eligible(p.value <= 100);
  if (p.type === "BUY_X_GET_Y") eligible(p.rules.buy && p.rules.get);
  if (p.type === "COMBO") eligible(new Set(p.rules.products).size >= 2);
  if (p.type === "HAPPY_HOUR")
    eligible(p.rules.from && p.rules.to && p.rules.from !== p.rules.to);
}
const ratio = (n, a, b) => Number((BigInt(n) * BigInt(a)) / BigInt(b));
export function calculate(p, items, clock) {
  const r = p.rules_json;
  if (p.type === "HAPPY_HOUR")
    eligible(
      r.from < r.to
        ? clock >= r.from && clock < r.to
        : clock >= r.from || clock < r.to,
    );
  const rows = items.filter(
    (l) =>
      l.net > 0 &&
      !r.exclude.includes(l.product_id) &&
      (!r.products.length || r.products.includes(l.product_id)),
  );
  const subtotal = rows.reduce((s, l) => s + l.net, 0);
  eligible(subtotal >= r.minSpend && subtotal > 0);
  let value = Number(p.value);
  if (["PERCENT", "HAPPY_HOUR"].includes(p.type))
    value = ratio(subtotal, value, 100);
  if (p.type === "COMBO") {
    const repetitions = Math.min(
      ...r.products.map((id) =>
        rows.reduce((n, l) => n + (l.product_id === id ? l.qty : 0), 0),
      ),
    );
    value = Number(BigInt(value) * BigInt(repetitions));
  }
  if (p.type === "BUY_X_GET_Y") {
    let free =
      Math.floor(rows.reduce((s, l) => s + l.qty, 0) / (r.buy + r.get)) * r.get;
    let basis = 0;
    for (const l of [...rows].sort((a, b) =>
      Number(BigInt(a.net) * BigInt(b.qty) - BigInt(b.net) * BigInt(a.qty)),
    )) {
      const units = Math.min(free, l.qty);
      basis += ratio(l.net, units, l.qty);
      free -= units;
    }
    value = ratio(basis, value, 100);
  }
  value = Math.min(subtotal, value, r.cap ?? subtotal);
  eligible(value > 0);
  let sum = 0,
    applied = 0;
  for (const row of rows) {
    sum += row.net;
    const portion = ratio(value, sum, subtotal) - applied;
    row.net -= portion;
    applied += portion;
  }
  return value;
}
export async function price(t, ctx, o, d, commit = false) {
  const { store } = ctx;
  const customer = d.customerId ?? o.customer_id ?? null;
  const profile = customer ? await member(t, store, customer) : null;
  const codes = d.codes ?? [];
  const bind = { store, order: o.id, customer };
  const promos = [];
  for (const code of [...codes].sort()) {
    const p = await one(
      "SELECT *,DATE_FORMAT(UTC_TIMESTAMP()+INTERVAL 7 HOUR,'%H:%i') storeClock FROM promotions WHERE store_id=$store AND code=$code AND status='ACTIVE' AND starts_at<=UTC_TIMESTAMP() AND ends_at>UTC_TIMESTAMP() FOR UPDATE",
      { store, code },
      t,
    );
    eligible(p);
    const r = p.rules_json;
    eligible(codes.length === 1 || r.stackable);
    eligible(!(r.membersOnly || r.perCustomer || r.tierIds.length) || customer);
    eligible(!r.tierIds.length || r.tierIds.includes(profile?.tier_id));
    const used = await query(
      "SELECT customer_id FROM promotion_usages WHERE promotion_id=$id AND order_id<>$order AND (status='USED' OR (status='RESERVED' AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP()))) FOR UPDATE",
      { ...bind, id: p.id },
      t,
    );
    eligible(
      used.length < p.max_usage &&
        (!r.perCustomer ||
          used.filter((u) => u.customer_id === customer).length <
            r.perCustomer),
    );
    promos.push(p);
  }
  const items = await query(
    "SELECT id,product_id,qty,unit_price_vnd FROM order_items WHERE order_id=$order AND status<>'CANCELLED' ORDER BY id FOR UPDATE",
    bind,
    t,
  );
  for (const i of items) i.gross = i.net = Number(i.unit_price_vnd) * i.qty;
  const discounts = promos
    .sort(
      (a, b) =>
        b.rules_json.priority - a.rules_json.priority ||
        a.code.localeCompare(b.code),
    )
    .map((p) => ({
      code: p.code,
      discount: calculate(p, items, p.storeClock),
    }));
  const total = items.reduce((s, r) => s + r.net, 0);
  const discount = Number(o.subtotal_vnd) - total;
  eligible(total > 0);
  if (commit) {
    conflict(!codes.length || d.expectedTotal === total);
    await release(t, o.id);
    for (const [i, p] of promos.entries())
      await query(
        "INSERT INTO promotion_usages(store_id,promotion_id,order_id,customer_id,status,expires_at,discount_vnd,snapshot_json) VALUES($store,$promo,$order,$customer,'RESERVED',UTC_TIMESTAMP()+INTERVAL 15 MINUTE,$amount,$snapshot) ON DUPLICATE KEY UPDATE customer_id=$customer,status='RESERVED',expires_at=UTC_TIMESTAMP()+INTERVAL 15 MINUTE,discount_vnd=$amount,snapshot_json=$snapshot,version=version+1",
        {
          ...bind,
          promo: p.id,
          amount: discounts[i].discount,
          snapshot: JSON.stringify(p),
        },
        t,
      );
    for (const row of items)
      await query(
        "UPDATE order_items SET discount_vnd=$discount WHERE id=$id",
        { discount: row.gross - row.net, id: row.id },
        t,
      );
    await query(
      "UPDATE orders SET customer_id=$customer,loyalty_snapshot=$snapshot,discount_vnd=$discount,total_vnd=$total WHERE id=$order",
      {
        ...bind,
        snapshot: profile
          ? JSON.stringify({ tier: profile.tier, benefit: profile.benefit })
          : null,
        discount,
        total,
      },
      t,
    );
  }
  return { total, discount, discounts };
}
export async function release(t, order) {
  await query(
    "UPDATE promotion_usages SET status='RELEASED',version=version+1 WHERE order_id=$order AND status='RESERVED'",
    { order },
    t,
  );
  await query(
    "UPDATE order_items SET discount_vnd=0 WHERE order_id=$order AND discount_vnd<>0",
    { order },
    t,
  );
  await query(
    "UPDATE orders SET discount_vnd=0,total_vnd=subtotal_vnd WHERE id=$order",
    { order },
    t,
  );
}
export async function freeze(t, order) {
  const rows = await query(
    "SELECT id,expires_at<=UTC_TIMESTAMP() expired FROM promotion_usages WHERE order_id=$order AND status='RESERVED' FOR UPDATE",
    { order },
    t,
  );
  conflict(!rows.some((r) => Number(r.expired)));
  await query(
    "UPDATE promotion_usages SET expires_at=NULL WHERE order_id=$order AND status='RESERVED'",
    { order },
    t,
  );
}
export async function consume(t, order) {
  await query(
    "UPDATE promotion_usages SET status='USED',version=version+1 WHERE order_id=$order AND status='RESERVED'",
    { order },
    t,
  );
}
export async function savePromo(t, ctx, key, d) {
  validateRules(d);
  for (const [table, ids] of [
    ["products", [...d.rules.products, ...d.rules.exclude]],
    ["loyalty_tiers", d.rules.tierIds],
  ]) {
    eligible(ids.length <= 200 && new Set(ids).size === ids.length);
    if (!ids.length) continue;
    const rows = await query(
      "SELECT id FROM " +
        table +
        " WHERE store_id=$store AND id IN (SELECT id FROM JSON_TABLE($ids, '$[*]' COLUMNS(id BIGINT UNSIGNED PATH '$')) j)",
      { store: ctx.store, ids: JSON.stringify(ids) },
      t,
    );
    eligible(rows.length === ids.length);
  }
  const bind = {
    ...d,
    store: ctx.store,
    key,
    rules: JSON.stringify(d.rules),
    start: new Date(d.startsAt),
    end: new Date(d.endsAt),
  };
  const fields =
    "code=$code,type=$type,value=$value,rules_json=$rules,starts_at=$start,ends_at=$end,max_usage=$maxUsage,status=$status";
  if (key) {
    const before = await one(
      "SELECT version FROM promotions WHERE store_id=$store AND id=$key FOR UPDATE",
      bind,
      t,
    );
    found(before);
    conflict(before.version === d.version);
    await query(
      "UPDATE promotions SET version=version+1," + fields + " WHERE id=$key",
      bind,
      t,
    );
  } else
    await query(
      "INSERT INTO promotions SET store_id=$store," + fields,
      bind,
      t,
    );
  await record(ctx, t, "promotion", key ?? (await lastId(t)), "save", null, d);
  return { code: d.code };
}
