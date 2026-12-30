import { randomUUID } from "node:crypto";
import { one, query } from "../auth/repository.js";
import { conflict, found, record } from "../catalog/service.js";
import { lastId } from "../orders/events.js";
import { D, convert, valid } from "./recipe.js";
import { post, lockStock, updateProducts } from "./ledger.js";
export async function receive(t, ctx, balance, line, reference) {
  const stock = balance.stock_item_id;
  const row = await one(
    "SELECT * FROM stock_items WHERE id=$stock",
    { stock },
    t,
  );
  const qty = await convert(t, ctx.store, row, line.qty, line.unit);
  const cost = new D(line.unitCost).times(line.qty).div(qty).toDecimalPlaces(6);
  valid(qty.gt(0) && cost.gte(0));
  const bind = {
    stock,
    store: ctx.store,
    code: line.lotCode,
    cost: cost.toFixed(6),
    expiry: line.expiresAt ? new Date(line.expiresAt) : null,
  };
  let lot = await one(
    "SELECT * FROM stock_lots WHERE stock_item_id=$stock AND lot_code=$code FOR UPDATE",
    bind,
    t,
  );
  if (!lot) {
    await query(
      "INSERT INTO stock_lots(store_id,stock_item_id,lot_code,expires_at,unit_cost) VALUES($store,$stock,$code,$expiry,$cost)",
      bind,
      t,
    );
    lot = await one(
      "SELECT * FROM stock_lots WHERE id=$id",
      { id: await lastId(t) },
      t,
    );
  } else {
    conflict(
      Number(new Date(lot.expires_at)) === Number(new Date(bind.expiry)),
    );
    const weighted = new D(lot.unit_cost)
      .times(lot.on_hand)
      .plus(cost.times(qty))
      .div(qty.plus(lot.on_hand));
    await query(
      "UPDATE stock_lots SET unit_cost=$weighted WHERE id=$id",
      { id: lot.id, weighted: weighted.toFixed(6) },
      t,
    );
  }
  await post(t, ctx, balance, lot, {
    qty,
    cost,
    type: "RECEIVE",
    source: "receipt",
    key: lot.id,
    event: randomUUID(),
    reason: line.reason,
    ...reference,
  });
  return lot.id;
}
export async function movement(t, ctx, d, type) {
  const id = d.stockItemId;
  const balance = (await lockStock(t, ctx.store, [id])).get(id);
  let lotId = d.lotId;
  if (type === "RECEIVE") lotId = await receive(t, ctx, balance, d);
  else {
    const lot = await one(
      "SELECT * FROM stock_lots WHERE id=$lotId AND stock_item_id=$id FOR UPDATE",
      { id, lotId },
      t,
    );
    found(lot);
    conflict(lot.version === d.version);
    const qty = new D(d.qty);
    valid(type === "ADJUST" ? !qty.isZero() : qty.gt(0));
    await post(t, ctx, balance, lot, {
      qty: type === "ADJUST" ? qty : qty.negated(),
      type,
      reason: d.reason,
      event: randomUUID(),
      key: lotId,
      source: "lot",
    });
  }
  await updateProducts(t, ctx.store, [id]);
  await record(ctx, t, "stock", id, type, null, d);
  return { lotId, onHand: balance.on_hand, averageCost: balance.average_cost };
}
export async function count(t, ctx, d) {
  const bind = { ...ctx, reason: d.reason, code: "KK-" + randomUUID() };
  await query(
    "INSERT INTO stocktakes(store_id,code,counted_by_id,reason) VALUES($store,$code,$actor,$reason)",
    bind,
    t,
  );
  const key = await lastId(t);
  for (const line of d.lines) {
    const lot = await one(
      "SELECT * FROM stock_lots WHERE store_id=$store AND id=$lotId",
      { ...ctx, ...line },
      t,
    );
    found(lot);
    conflict(lot.version === line.version);
    await query(
      "INSERT INTO stocktake_items(store_id,stocktake_id,stock_item_id,lot_id,lot_version,expected_qty,counted_qty) VALUES($store,$key,$stock,$lotId,$version,$expected,$qty)",
      {
        store: ctx.store,
        key,
        stock: lot.stock_item_id,
        expected: lot.on_hand,
        ...line,
      },
      t,
    );
  }
  await record(ctx, t, "stocktake", key, "count", null, d);
  return { id: key, version: 1 };
}
export async function approveCount(t, ctx, key, d) {
  const bind = { ...ctx, key };
  const doc = await one(
    "SELECT * FROM stocktakes WHERE store_id=$store AND id=$key FOR UPDATE",
    bind,
    t,
  );
  found(doc);
  conflict(doc.version === d.version && doc.status === "DRAFT");
  const lines = await query(
    "SELECT * FROM stocktake_items WHERE stocktake_id=$key ORDER BY stock_item_id,lot_id",
    bind,
    t,
  );
  const ids = lines.map((l) => l.stock_item_id);
  const balances = await lockStock(t, ctx.store, ids);
  for (const line of lines) {
    const lot = await one(
      "SELECT * FROM stock_lots WHERE id=$lot_id FOR UPDATE",
      line,
      t,
    );
    conflict(lot.version === line.lot_version);
    await post(t, ctx, balances.get(line.stock_item_id), lot, {
      type: "COUNT",
      qty: line.variance,
      key,
      source: "stocktake",
      event: "COUNT:" + line.id,
      reason: doc.reason,
    });
  }
  await query(
    "UPDATE stocktakes SET status='CONFIRMED',approved_by_id=$actor,version=version+1 WHERE id=$key",
    bind,
    t,
  );
  await updateProducts(t, ctx.store, ids);
  await record(ctx, t, "stocktake", key, "confirm", null, d);
  return { id: key, status: "CONFIRMED" };
}
export function reconcile(store, t) {
  return query(
    "SELECT b.stock_item_id stockItemId,b.on_hand,b.reserved,COALESCE(m.qty,0) ledger,COALESCE(m.held,0) ledgerReserved FROM stock_balances b LEFT JOIN (SELECT stock_item_id,SUM(qty_delta) qty,SUM(reserve_delta) held FROM inventory_transactions WHERE store_id=$store GROUP BY stock_item_id) m ON b.stock_item_id=m.stock_item_id LEFT JOIN (SELECT stock_item_id,SUM(on_hand) qty,SUM(reserved) held FROM stock_lots WHERE store_id=$store GROUP BY stock_item_id) l ON b.stock_item_id=l.stock_item_id WHERE b.store_id=$store AND (b.on_hand<>COALESCE(m.qty,0) OR b.reserved<>COALESCE(m.held,0) OR b.on_hand<>COALESCE(l.qty,0) OR b.reserved<>COALESCE(l.held,0))",
    { store },
    t,
  );
}
