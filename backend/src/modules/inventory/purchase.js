import { randomUUID } from "node:crypto";
import { one, query } from "../auth/repository.js";
import { record, found, conflict } from "../catalog/service.js";
import { lastId } from "../orders/events.js";
import { D, valid } from "./recipe.js";
import { lockStock, updateProducts } from "./ledger.js";
import { receive } from "./stock.js";
export async function getPO(t, ctx, key, lock = false) {
  const bind = { store: ctx.store, key };
  const doc = await one(
    "SELECT id,code,supplier_id supplierId,status,total_vnd total,due_at dueAt,invoice_ref invoiceRef,payment_status paymentStatus,version FROM purchase_orders WHERE store_id=$store AND id=$key" +
      (lock ? " FOR UPDATE" : ""),
    bind,
    t,
  );
  found(doc);
  doc.lines = await query(
    "SELECT id,stock_item_id stockItemId,ordered_qty qty,received_qty received,unit_price unitPrice FROM purchase_order_items WHERE purchase_order_id=$key ORDER BY stock_item_id" +
      (lock ? " FOR UPDATE" : ""),
    bind,
    t,
  );
  doc.receipts = await query(
    "SELECT id,code,status,version,confirmed_at confirmedAt FROM purchase_receipts WHERE purchase_order_id=$key ORDER BY id" +
      (lock ? " FOR UPDATE" : ""),
    bind,
    t,
  );
  return doc;
}
export async function savePO(t, ctx, key, d) {
  const before = key && (await getPO(t, ctx, key, true));
  if (before)
    conflict(before.version === d.version && before.status === "DRAFT");
  const total = d.lines
    .reduce((n, l) => n.plus(new D(l.qty).times(l.unitPrice)), new D(0))
    .toDecimalPlaces(0, D.ROUND_HALF_UP);
  valid(total.lte(Number.MAX_SAFE_INTEGER));
  const bind = {
    store: ctx.store,
    key,
    supplier: d.supplierId,
    total: total.toString(),
    due: d.dueAt ? new Date(d.dueAt) : null,
    invoice: d.invoiceRef ?? null,
    code: "PO-" + randomUUID(),
  };
  found(
    await one(
      "SELECT id FROM suppliers WHERE id=$supplier AND store_id=$store AND status='ACTIVE' FOR SHARE",
      bind,
      t,
    ),
  );
  if (key) {
    await query(
      "UPDATE purchase_orders SET supplier_id=$supplier,total_vnd=$total,due_at=$due,invoice_ref=$invoice,version=version+1 WHERE id=$key",
      bind,
      t,
    );
    await query(
      "DELETE FROM purchase_order_items WHERE purchase_order_id=$key",
      bind,
      t,
    );
  } else {
    await query(
      "INSERT INTO purchase_orders(store_id,supplier_id,code,total_vnd,due_at,invoice_ref) VALUES($store,$supplier,$code,$total,$due,$invoice)",
      bind,
      t,
    );
    key = await lastId(t);
  }
  for (const l of d.lines) {
    valid(new D(l.qty).gt(0));
    await query(
      "INSERT INTO purchase_order_items(store_id,purchase_order_id,stock_item_id,ordered_qty,unit_price) VALUES($store,$key,$stockItemId,$qty,$unitPrice)",
      { ...l, store: ctx.store, key },
      t,
    );
  }
  await record(ctx, t, "purchase", key, "save", before, d);
  return getPO(t, ctx, key);
}
export async function advance(t, ctx, key, d, op) {
  const po = await getPO(t, ctx, key, true);
  conflict(po.version === d.version);
  if (op === "order") conflict(po.status === "DRAFT");
  else
    conflict(
      ["DRAFT", "ORDERED", "PARTIAL"].includes(po.status) &&
        !po.receipts.some((r) => r.status === "DRAFT"),
    );
  await query(
    "UPDATE purchase_orders SET version=version+1,status=$status WHERE id=$key",
    { key, status: op === "order" ? "ORDERED" : "CANCELLED" },
    t,
  );
  await record(ctx, t, "purchase", key, op, null, d);
  return getPO(t, ctx, key);
}
export async function receipt(t, ctx, key, d) {
  const po = await getPO(t, ctx, key, true);
  conflict(
    ["ORDERED", "PARTIAL"].includes(po.status) && d.version === po.version,
  );
  await query(
    "INSERT INTO purchase_receipts(store_id,purchase_order_id,code,received_by_id) VALUES($store,$key,$code,$actor)",
    { ...ctx, key, code: "PN-" + randomUUID() },
    t,
  );
  const receipt = await lastId(t);
  for (const l of d.lines) {
    const item = po.lines.find((x) => x.id === l.itemId);
    found(item);
    valid(new D(l.qty).gt(0) && new D(l.qty).plus(item.received).lte(item.qty));
    item.received = new D(item.received).plus(l.qty).toFixed(6);
    await query(
      "INSERT INTO purchase_receipt_items(store_id,receipt_id,purchase_order_item_id,qty,lot_code,expires_at,unit_price) VALUES($store,$receipt,$itemId,$qty,$lotCode,$expiry,$unitPrice)",
      {
        ...l,
        store: ctx.store,
        receipt,
        expiry: l.expiresAt ? new Date(l.expiresAt) : null,
      },
      t,
    );
  }
  await query(
    "UPDATE purchase_orders SET version=version+1 WHERE id=$key",
    { key },
    t,
  );
  await record(ctx, t, "receipt", receipt, "draft", null, d);
  return { id: receipt, version: 1 };
}
export async function confirm(t, ctx, key, d) {
  const bind = { store: ctx.store, key };
  const info = await one(
    "SELECT purchase_order_id po FROM purchase_receipts WHERE store_id=$store AND id=$key",
    bind,
    t,
  );
  found(info);
  const po = await getPO(t, ctx, info.po, true);
  const doc = po.receipts.find((r) => r.id === key);
  conflict(
    doc.version === d.version &&
      doc.status === "DRAFT" &&
      ["ORDERED", "PARTIAL"].includes(po.status),
  );
  const lines = await query(
    "SELECT l.id,i.stock_item_id stock,l.qty,l.lot_code lotCode,l.expires_at expiresAt,l.unit_price unitCost,i.id item FROM purchase_receipt_items l JOIN purchase_order_items i ON i.id=l.purchase_order_item_id WHERE l.receipt_id=$key AND i.purchase_order_id=$po ORDER BY i.stock_item_id,l.id FOR UPDATE",
    { ...bind, ...info },
    t,
  );
  conflict(lines.length);
  const balances = await lockStock(
    t,
    ctx.store,
    lines.map((l) => l.stock),
  );
  for (const l of lines) {
    const item = po.lines.find((i) => i.id === l.item);
    const qty = new D(item.received).plus(l.qty);
    conflict(qty.lte(item.qty));
    item.received = qty.toFixed(6);
    await receive(t, ctx, balances.get(l.stock), l, {
      source: "purchase_receipt",
      key,
      event: "RECEIVE:" + l.id,
      reason: po.code,
    });
    await query(
      "UPDATE purchase_order_items SET received_qty=$qty,version=version+1 WHERE id=$id",
      { id: item.id, qty: item.received },
      t,
    );
    await query(
      "UPDATE supplier_ingredients m JOIN stock_items s ON s.ingredient_id=m.ingredient_id SET m.last_price=$unitCost,m.version=m.version+1 WHERE s.id=$stock AND m.supplier_id=$supplier",
      { ...l, supplier: po.supplierId },
      t,
    );
  }
  const status = po.lines.every((i) => new D(i.received).eq(i.qty))
    ? "RECEIVED"
    : "PARTIAL";
  await query(
    "UPDATE purchase_receipts SET status='CONFIRMED',version=version+1,confirmed_at=UTC_TIMESTAMP() WHERE id=$key",
    bind,
    t,
  );
  await query(
    "UPDATE purchase_orders SET status=$status,version=version+1 WHERE id=$po",
    { ...info, status },
    t,
  );
  await updateProducts(
    t,
    ctx.store,
    lines.map((l) => l.stock),
  );
  await record(ctx, t, "receipt", key, "confirm", null, { status });
  return { id: key, status };
}
