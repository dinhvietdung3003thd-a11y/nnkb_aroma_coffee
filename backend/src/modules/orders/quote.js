import { requirements, availableStock, D } from "../inventory/recipe.js";
import { z } from "zod";
import { one, query } from "../auth/repository.js";
import { id, requireValue as check } from "../auth/validator.js";
const count = z.number().int().min(1).max(100);
export const line = z.strictObject({
  productId: id,
  variantId: id,
  qty: count,
  toppings: z
    .array(z.strictObject({ toppingId: id, qty: count }))
    .max(50)
    .default([]),
  options: z
    .record(
      z.string().max(100),
      z.union([z.string().max(100), z.array(z.string().max(100)).max(50)]),
    )
    .default({}),
  note: z.string().trim().max(500).default(""),
});
export const items = z.array(line).min(1).max(100);
export const orderInput = z
  .strictObject({
    type: z.enum(["DINE_IN", "TAKEAWAY"]),
    tableSessionId: id.optional(),
    items,
    expectedTotal: z.number().int().nonnegative().optional(),
  })
  .refine((d) => (d.type === "DINE_IN") === !!d.tableSessionId);
const valid = (ok) =>
  check(ok, 422, "INVALID_SELECTION", "Món, size hoặc tùy chọn không hợp lệ");
export function money(value) {
  valid(Number.isSafeInteger(value) && value >= 0);
  return value;
}
export async function quote(store, lines, t, confirming = false) {
  let subtotal = 0;
  const result = [],
    counts = new Map();
  for (const item of lines) {
    const bind = { store, p: item.productId, v: item.variantId };
    const p = await one(
      "SELECT p.name,p.code,p.quantity,p.unit,v.sku,v.label,v.price_vnd,c.code category FROM products p JOIN categories c ON c.id=p.category_id JOIN product_variants v ON v.product_id=p.id WHERE p.store_id=$store AND p.id=$p AND v.id=$v AND p.status='ACTIVE' AND c.status='ACTIVE' AND v.status='ACTIVE' AND p.deleted_at IS NULL AND c.deleted_at IS NULL" +
        (t ? " FOR SHARE" : ""),
      bind,
      t,
    );
    valid(p);

    const groups = await query(
      "SELECT * FROM product_option_groups WHERE product_id=$p",
      bind,
      t,
    );
    valid(
      Object.keys(item.options).every((k) => groups.some((g) => g.name === k)),
    );
    for (const group of groups) {
      const selected = Object.hasOwn(item.options, group.name)
        ? [item.options[group.name]].flat()
        : [];
      valid(
        selected.length >= group.min_select &&
          selected.length <= group.max_select &&
          new Set(selected).size === selected.length &&
          selected.every((v) => group.options_json.includes(v)),
      );
    }
    const extras = await query(
      "SELECT t.id,t.name,t.price_vnd,pt.min_qty,pt.max_qty,t.status FROM product_toppings pt JOIN toppings t ON t.id=pt.topping_id WHERE pt.product_id=$p",
      bind,
      t,
    );
    const toppings = [];
    let price = money(Number(p.price_vnd));
    for (const extra of extras) {
      const found = item.toppings.filter((x) => x.toppingId === extra.id);
      const qty = found[0]?.qty ?? 0;
      valid(
        found.length <= 1 &&
          qty >= extra.min_qty &&
          qty <= extra.max_qty &&
          (!qty || extra.status === "ACTIVE"),
      );
      if (qty) {
        toppings.push({
          toppingId: extra.id,
          name: extra.name,
          qty,
          price: Number(extra.price_vnd),
        });
        price = money(price + Number(extra.price_vnd) * qty);
      }
    }
    valid(toppings.length === item.toppings.length);
    if (!confirming) {
      const recipe = await requirements(t, store, bind.v, toppings, false);
      valid(recipe?.lines.length);
      for (const { stock, qty } of recipe.lines)
        counts.set(
          stock,
          (counts.get(stock) ?? new D(0)).plus(new D(qty).times(item.qty)),
        );
    }
    subtotal = money(subtotal + money(price * item.qty));
    result.push({
      ...item,
      name: p.name,
      code: p.code,
      unit: p.unit,
      sku: p.sku,
      label: p.label,
      station: p.category === "DM06" ? "FOOD" : "BAR",
      toppings,
      unitPrice: price,
    });
  }
  for (const [stock, qty] of counts)
    valid((await availableStock(t, stock)).gte(qty));
  return { items: result, subtotal, discount: 0, total: subtotal };
}
