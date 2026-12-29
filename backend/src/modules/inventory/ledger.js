import { one, query } from "../auth/repository.js";
import { requireValue as check } from "../auth/validator.js";
import { found, conflict } from "../catalog/service.js";
import { D, ordered, refresh, requirements } from "./recipe.js";
import { lastId } from "../orders/events.js";
const enough = (v) =>
  check(
    v,
    409,
    "INSUFFICIENT_STOCK",
    "Không đủ tồn khả dụng hoặc lô đã hết hạn",
  );
export async function lockStock(t, store, ids) {
  const balances = new Map();
  for (const id of ordered(ids)) {
    const row = await one(
      "SELECT * FROM stock_balances WHERE store_id=$store AND stock_item_id=$id FOR UPDATE",
      { store, id },
      t,
    );
    found(row);
    balances.set(id, row);
  }
  return balances;
}
export async function updateProducts(t, store, ids) {
  const products = [];
  for (const id of ordered(ids)) {
    const rows = await query(
      "SELECT product_id id FROM product_variants v JOIN stock_items s ON s.product_variant_id=v.id WHERE s.id=$id UNION SELECT v.product_id FROM recipe_lines l JOIN recipes r ON r.id=l.recipe_id AND r.status='ACTIVE' JOIN product_variants v ON v.id=r.product_variant_id WHERE l.stock_item_id=$id UNION SELECT p.product_id FROM recipe_lines l JOIN recipes r ON r.id=l.recipe_id AND r.status='ACTIVE' JOIN product_toppings p ON p.topping_id=r.topping_id WHERE l.stock_item_id=$id",
      { id },
      t,
    );
    products.push(...rows.map((r) => r.id));
  }
  for (const id of ordered(products)) await refresh(t, store, id);
}
export async function post(
  t,
  ctx,
  balance,
  lot,
  {
    type,
    qty = "0",
    hold = "0",
    cost = balance.average_cost,
    source,
    key,
    event,
    reason,
  },
) {
  const next = new D(balance.on_hand).plus(qty);
  const held = new D(balance.reserved).plus(hold);
  const available = new D(lot.on_hand).plus(qty);
  const reserved = new D(lot.reserved).plus(hold);
  enough(
    next.gte(held) && held.gte(0) && available.gte(reserved) && reserved.gte(0),
  );
  let avg = new D(balance.average_cost);
  if (new D(qty).gt(0))
    avg = avg.times(balance.on_hand).plus(new D(cost).times(qty)).div(next);
  const bind = {
    store: ctx.store,
    actor: ctx.actor ?? null,
    stock: balance.stock_item_id,
    lot: lot.id,
    qty: new D(qty).toFixed(6),
    hold: new D(hold).toFixed(6),
    avg: avg.toFixed(6),
    cost: new D(cost).toFixed(6),
    type,
    source,
    key,
    event,
    reason,
  };
  await query(
    "INSERT INTO inventory_transactions(store_id,stock_item_id,lot_id,actor_id,type,qty_delta,reserve_delta,unit_cost,reference_type,reference_id,event_key,reason) VALUES($store,$stock,$lot,$actor,$type,$qty,$hold,$cost,$source,$key,$event,$reason)",
    bind,
    t,
  );
  await query(
    "UPDATE stock_balances SET on_hand=on_hand+$qty,reserved=reserved+$hold,average_cost=$avg,version=version+1 WHERE stock_item_id=$stock AND store_id=$store",
    bind,
    t,
  );
  await query(
    "UPDATE stock_lots SET on_hand=on_hand+$qty,reserved=reserved+$hold,version=version+1 WHERE id=$lot AND stock_item_id=$stock",
    bind,
    t,
  );
  Object.assign(balance, {
    on_hand: next.toFixed(6),
    reserved: held.toFixed(6),
    average_cost: bind.avg,
  });
  Object.assign(lot, {
    on_hand: available.toFixed(6),
    reserved: reserved.toFixed(6),
  });
}
export async function reserve(t, ctx, lines) {
  const plans = [];
  for (const { id, snapshot } of lines) {
    const recipe = await requirements(
      t,
      ctx.store,
      snapshot.variantId,
      snapshot.toppings,
    );
    await query(
      "UPDATE order_items SET recipe_snapshot_json=$recipe WHERE id=$id AND store_id=$store",
      { store: ctx.store, id, recipe: JSON.stringify(recipe) },
      t,
    );
    for (const { stock, qty } of recipe.lines)
      plans.push({ id, stock, qty: new D(qty).times(snapshot.qty) });
  }
  const ids = ordered(plans.map((p) => p.stock));
  const balances = await lockStock(t, ctx.store, ids);
  for (const stock of ids) {
    const lots = await query(
      "SELECT * FROM stock_lots WHERE stock_item_id=$stock AND on_hand>reserved AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP()) ORDER BY expires_at IS NULL,expires_at,created_at,id FOR UPDATE",
      { stock },
      t,
    );
    for (const line of plans.filter((p) => p.stock === stock)) {
      let left = line.qty;
      for (const lot of lots) {
        const qty = D.min(left, new D(lot.on_hand).minus(lot.reserved));
        if (qty.isZero()) continue;
        const event = "RESERVE:" + line.id + ":" + lot.id;
        await query(
          "INSERT INTO inventory_reservations(store_id,order_item_id,stock_item_id,lot_id,qty,status,event_key) VALUES($store,$id,$stock,$lot,$qty,'RESERVED',$event)",
          {
            store: ctx.store,
            id: line.id,
            stock,
            lot: lot.id,
            qty: qty.toFixed(6),
            event,
          },
          t,
        );
        await post(t, ctx, balances.get(stock), lot, {
          type: "RESERVE",
          hold: qty,
          source: "order_item",
          key: line.id,
          event,
          reason: "Xác nhận món",
        });
        left = left.minus(qty);
        if (left.isZero()) break;
      }
      enough(left.isZero());
    }
  }
  await updateProducts(t, ctx.store, ids);
}
export async function finish(t, ctx, lines, type, reason) {
  const rows = [];
  for (const { id } of lines) {
    const parts = await query(
      "SELECT * FROM inventory_reservations WHERE store_id=$store AND order_item_id=$id ORDER BY stock_item_id,lot_id FOR UPDATE",
      { store: ctx.store, id },
      t,
    );
    conflict(
      parts.length &&
        parts.every(
          (p) => p.status === (type === "WASTE" ? "CONSUMED" : "RESERVED"),
        ),
    );
    rows.push(...parts);
  }
  const ids = ordered(rows.map((r) => r.stock_item_id)),
    balances = await lockStock(t, ctx.store, ids),
    costs = new Map();
  for (const r of rows) {
    const lot = await one(
      "SELECT *,expires_at IS NOT NULL AND expires_at<=UTC_TIMESTAMP() expired FROM stock_lots WHERE id=$lot_id FOR UPDATE",
      r,
      t,
    );
    if (type === "CONSUME") enough(!Number(lot.expired));
    const balance = balances.get(r.stock_item_id);
    const qty = new D(r.qty),
      key = r.order_item_id;
    await post(t, ctx, balance, lot, {
      type,
      qty: type === "CONSUME" ? qty.negated() : 0,
      hold: type === "WASTE" ? 0 : qty.negated(),
      source: "order_item",
      key,
      event: type + ":" + r.id,
      reason: reason ?? type,
    });
    const state = { WASTE: "WASTED", RELEASE: "RELEASED", CONSUME: "CONSUMED" }[
      type
    ];
    await query(
      "UPDATE inventory_reservations SET status=$state,version=version+1 WHERE id=$id",
      { id: r.id, state },
      t,
    );
    costs.set(
      key,
      (costs.get(key) ?? new D(0)).plus(qty.times(balance.average_cost)),
    );
  }
  if (type === "CONSUME")
    for (const [id, cost] of costs)
      await query(
        "UPDATE order_items SET cost_snapshot=$cost WHERE id=$id",
        { id, cost: cost.toFixed(6) },
        t,
      );
  await updateProducts(t, ctx.store, ids);
}
export async function createStock(
  t,
  store,
  unit,
  ingredient = null,
  variant = null,
) {
  await query(
    "INSERT INTO stock_items(store_id,base_unit,ingredient_id,product_variant_id) VALUES($store,$unit,$ingredient,$variant)",
    { store, unit, ingredient, variant },
    t,
  );
  const stock = await lastId(t);
  await query(
    "INSERT INTO stock_balances(store_id,stock_item_id) VALUES($store,$stock)",
    { store, stock },
    t,
  );
  return stock;
}
