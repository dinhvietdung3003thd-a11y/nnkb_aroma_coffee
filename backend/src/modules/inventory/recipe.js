import Decimal from "decimal.js";
import { query, one } from "../auth/repository.js";
import { requireValue as check } from "../auth/validator.js";
import { found, conflict, record } from "../catalog/service.js";
import { lastId } from "../orders/events.js";
import { changed } from "../search/events.js";
export const D = Decimal.clone({ precision: 48 });
export const valid = (v) =>
  check(
    v,
    422,
    "INVALID_RECIPE",
    "Thiếu công thức, nguyên liệu hoặc sai đơn vị",
  );
export const ordered = (ids) =>
  [...new Set(ids)].sort((a, b) => a.length - b.length || a.localeCompare(b));
export const units = {
  g: ["MASS", "g", 1],
  kg: ["MASS", "g", 1000],
  ml: ["VOLUME", "ml", 1],
  l: ["VOLUME", "ml", 1000],
  pcs: ["COUNT", "pcs", 1],
};
export async function convert(t, store, item, qty, unit) {
  const value = new D(qty);
  valid(value.isFinite() && value.gte(0));
  if (!unit || unit === item.base_unit) return value;
  if (Object.hasOwn(units, unit)) {
    valid(units[unit][1] === item.base_unit);
    return value.times(units[unit][2]);
  }
  const factor = await one(
    "SELECT factor FROM unit_conversions WHERE store_id=$store AND ingredient_id=$ingredient AND from_unit=$unit AND to_unit=$base",
    { store, ingredient: item.ingredient_id, unit, base: item.base_unit },
    t,
  );
  valid(factor);
  return value.times(factor.factor).toDecimalPlaces(6);
}
const target = (type) =>
  type === "variants" ? "product_variant_id" : "topping_id";
export async function recipes(t, store, type, id) {
  const rows = await query(
    "SELECT id,revision,status,version,effective_at effectiveAt FROM recipes WHERE store_id=$store AND " +
      target(type) +
      "=$id ORDER BY revision DESC",
    { store, id },
    t,
  );
  for (const row of rows) {
    row.lines = await query(
      "SELECT l.stock_item_id stockItemId,l.amount_base amount,l.waste_factor waste,i.name,i.base_unit unit,b.average_cost cost FROM recipe_lines l JOIN stock_balances b ON b.stock_item_id=l.stock_item_id JOIN stock_items s ON s.id=l.stock_item_id JOIN ingredients i ON i.id=s.ingredient_id WHERE l.recipe_id=$id ORDER BY l.stock_item_id",
      row,
      t,
    );
    row.cost = row.lines
      .reduce((sum, l) => sum.plus(required(l).times(l.cost)), new D(0))
      .toFixed(6);
  }
  return rows;
}
export async function draft(t, ctx, type, id, lines) {
  const { store } = ctx;
  const key = target(type);
  found(
    await one(
      (type === "variants"
        ? "SELECT v.id FROM product_variants v JOIN products p ON p.id=v.product_id WHERE v.id=$id AND v.store_id=$store AND p.tracking_mode='RECIPE'"
        : "SELECT id FROM toppings WHERE id=$id AND store_id=$store") +
        " FOR UPDATE",
      { store, id },
      t,
    ),
  );
  const last = await one(
    "SELECT revision FROM recipes WHERE " +
      key +
      "=$id ORDER BY revision DESC LIMIT 1 FOR UPDATE",
    { id },
    t,
  );
  await query(
    "INSERT INTO recipes(store_id," +
      key +
      ",revision) VALUES($store,$id,$revision)",
    { store, id, revision: (last?.revision ?? 0) + 1 },
    t,
  );
  const recipe = await lastId(t);
  for (const line of lines) {
    const item = await one(
      "SELECT s.* FROM stock_items s JOIN ingredients i ON i.id=s.ingredient_id WHERE s.id=$stockItemId AND s.store_id=$store AND i.status='ACTIVE' FOR SHARE",
      { ...line, store },
      t,
    );
    found(item);
    const amount = await convert(t, store, item, line.amount, line.unit);
    valid(amount.gt(0));
    await query(
      "INSERT INTO recipe_lines(store_id,recipe_id,stock_item_id,amount_base,waste_factor) VALUES($store,$recipe,$stockItemId,$amount,$waste)",
      { ...line, amount: amount.toFixed(6), recipe, store },
      t,
    );
  }
  await record(ctx, t, "recipe", recipe, "create", null, { type, id, lines });
  return { id: recipe, version: 1 };
}
function required(row) {
  return new D(row.amount)
    .times(new D(row.waste).plus(1))
    .toDecimalPlaces(6, D.ROUND_UP);
}
export async function requirements(
  t,
  store,
  variant,
  toppings = [],
  strict = true,
) {
  const totals = new Map(),
    versions = [];
  const add = (id, value) =>
    totals.set(id, (totals.get(id) ?? new D(0)).plus(value));
  for (const { type, id, qty } of [
    { type: "variants", id: variant, qty: 1 },
    ...toppings.map((x) => ({ type: "toppings", id: x.toppingId, qty: x.qty })),
  ]) {
    if (type === "variants") {
      const stock = await one(
        "SELECT s.id FROM stock_items s JOIN product_variants v ON v.id=s.product_variant_id JOIN products p ON p.id=v.product_id WHERE s.store_id=$store AND s.product_variant_id=$id AND p.tracking_mode='STOCK'",
        { store, id },
        t,
      );
      if (stock) {
        add(stock.id, new D(1));
        continue;
      }
    }
    const lines = await query(
      "SELECT r.id,r.revision,l.stock_item_id stock,l.amount_base amount,l.waste_factor waste,i.status FROM recipes r JOIN recipe_lines l ON l.recipe_id=r.id JOIN stock_items s ON s.id=l.stock_item_id JOIN ingredients i ON i.id=s.ingredient_id WHERE r.store_id=$store AND r." +
        target(type) +
        "=$id AND r.status='ACTIVE' ORDER BY l.stock_item_id" +
        (strict ? " FOR SHARE" : ""),
      { store, id },
      t,
    );
    if (!lines.length || lines.some((l) => l.status !== "ACTIVE")) {
      if (strict) valid(false);
      return null;
    }
    versions.push({
      type,
      id,
      recipe: lines[0].id,
      revision: lines[0].revision,
    });
    for (const line of lines) add(line.stock, required(line).times(qty));
  }
  return {
    versions,
    lines: ordered(totals.keys()).map((stock) => ({
      stock,
      qty: totals.get(stock).toFixed(6),
    })),
  };
}
export async function availableStock(t, stock) {
  const row = await one(
    "SELECT COALESCE(SUM(on_hand-reserved),0) amount FROM stock_lots WHERE stock_item_id=$stock AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP())",
    { stock },
    t,
  );
  return new D(row.amount);
}
export async function availability(t, store, variant, toppings = []) {
  const recipe = await requirements(t, store, variant, toppings, false);
  if (!recipe) return "0";
  let count = null;
  for (const line of recipe.lines) {
    const possible = (await availableStock(t, line.stock)).dividedToIntegerBy(
      line.qty,
    );
    count = count === null ? possible : D.min(count, possible);
  }
  return count?.toFixed(0) ?? "0";
}
export async function refresh(t, store, product) {
  const variants = await query(
    "SELECT id,status FROM product_variants WHERE store_id=$store AND product_id=$product ORDER BY is_default DESC,id",
    { store, product },
    t,
  );
  let quantity = "0";
  for (const [index, v] of variants.entries()) {
    const value =
      v.status === "ACTIVE" ? await availability(t, store, v.id) : "0";
    if (!index) quantity = value;
    if (v.status === "ACTIVE" && new D(value).lte(0))
      await query(
        "INSERT INTO demand_observations(store_id,variant_id,business_date,stockout) VALUES($store,$id,DATE(UTC_TIMESTAMP()+INTERVAL 7 HOUR),1) ON DUPLICATE KEY UPDATE stockout=1",
        { store, id: v.id },
        t,
      );
    await query(
      "UPDATE product_variants SET available_qty=$value WHERE id=$id",
      { id: v.id, value },
      t,
    );
  }
  await query(
    "UPDATE products SET quantity=$quantity,reserved_quantity=0 WHERE store_id=$store AND id=$product",
    { store, product, quantity },
    t,
  );
  await changed(t, store, product);
}
export async function activate(t, ctx, id, version) {
  const { store } = ctx;
  const row = await one(
    "SELECT * FROM recipes WHERE id=$id AND store_id=$store FOR UPDATE",
    { store, id },
    t,
  );
  found(row);
  conflict(row.version === version && row.status === "DRAFT");
  const column = row.product_variant_id ? "product_variant_id" : "topping_id";
  const key = row[column];
  const lines = await query(
    "SELECT i.status FROM recipe_lines l JOIN stock_items s ON s.id=l.stock_item_id JOIN ingredients i ON i.id=s.ingredient_id WHERE l.recipe_id=$id FOR SHARE",
    { id },
    t,
  );
  valid(lines.length && lines.every((l) => l.status === "ACTIVE"));
  await query(
    "UPDATE recipes SET status='ARCHIVED',version=version+1 WHERE " +
      column +
      "=$key AND status='ACTIVE'",
    { key },
    t,
  );
  await query(
    "UPDATE recipes SET status='ACTIVE',version=version+1,effective_at=UTC_TIMESTAMP() WHERE id=$id",
    { id },
    t,
  );
  const products = await query(
    row.product_variant_id
      ? "SELECT product_id id FROM product_variants WHERE id=$key"
      : "SELECT product_id id FROM product_toppings WHERE topping_id=$key",
    { key },
    t,
  );
  for (const p of products) await refresh(t, store, p.id);
  await record(ctx, t, "recipe", id, "activate", null, {
    revision: row.revision,
  });
  return { id, version: version + 1 };
}
