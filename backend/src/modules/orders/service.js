import { earn } from "../people/loyalty.js";
import { mutable } from "./mutable.js";
import { reserve, finish } from "../inventory/ledger.js";
import { requireValue as check } from "../auth/validator.js";
import { randomUUID } from "node:crypto";
import { query, one } from "../auth/repository.js";
import { found, conflict } from "../catalog/service.js";
import { quote, money } from "./quote.js";
import { history, emit, lastId } from "./events.js";
export const locked = async (t, ctx, id) => {
  const row = await one(
    "SELECT * FROM orders WHERE store_id=$store AND id=$id FOR UPDATE",
    { store: ctx.store, id },
    t,
  );
  found(row);
  return row;
};
export async function details(ctx, id, t) {
  const bind = { store: ctx.store, id };
  const row = await one(
    "SELECT (SELECT value_json->'$.prepay' FROM system_settings WHERE store_id=$store AND `key`='checkout') prepay,EXISTS(SELECT 1 FROM bills WHERE order_id=orders.id AND status<>'VOID') billed,id,code,type,table_session_id tableSessionId,status,payment_status paymentStatus,version,subtotal_vnd subtotal,discount_vnd discount,total_vnd total,created_at createdAt FROM orders WHERE id=$id AND store_id=$store",
    bind,
    t,
  );
  found(row);
  const items = await query(
    "SELECT id,product_snapshot_json snapshot,status,version FROM order_items WHERE order_id=$id AND store_id=$store ORDER BY id",
    bind,
    t,
  );
  const events = await query(
    "SELECT order_item_id itemId,from_state fromState,to_state toState,created_at atTime,reason FROM order_status_history WHERE order_id=$id AND store_id=$store ORDER BY id",
    bind,
    t,
  );
  return {
    ...row,
    total: Number(row.total),
    subtotal: Number(row.subtotal),
    discount: Number(row.discount),
    items,
    events,
  };
}
export async function editPending(t, ctx, id, item, data) {
  const o = await locked(t, ctx, id);
  conflict(o.status === "PENDING" && o.payment_status === "UNPAID");
  const row = await one(
    "SELECT product_snapshot_json snapshot,version,status FROM order_items WHERE id=$item AND order_id=$id FOR UPDATE",
    { item, id },
    t,
  );
  found(row);
  conflict(row.status === "PENDING" && row.version === data.version);
  const { productId, variantId, toppings, options } = row.snapshot;
  const next = (
    await quote(
      ctx.store,
      [
        {
          productId,
          variantId,
          toppings: toppings.map(({ toppingId, qty }) => ({ toppingId, qty })),
          options,
          qty: data.qty,
          note: data.note,
        },
      ],
      t,
    )
  ).items[0];
  conflict(next.unitPrice === row.snapshot.unitPrice);
  await query(
    "UPDATE order_items SET version=version+1,note=$note,qty=$qty,product_snapshot_json=$snapshot WHERE id=$item",
    { item, qty: data.qty, note: data.note, snapshot: JSON.stringify(next) },
    t,
  );
  await history(
    t,
    ctx,
    id,
    item,
    row.status,
    row.status,
    "Cập nhật số lượng và ghi chú",
  );
  return recalc(t, ctx, o);
}
async function append(t, ctx, order, items, status) {
  const appended = [];
  for (const item of items) {
    await query(
      "INSERT INTO order_items(store_id,order_id,product_id,variant_id,qty,unit_price_vnd,status,station,note,product_snapshot_json) VALUES($store,$order,$productId,$variantId,$qty,$unitPrice,$status,$station,$note,$snapshot)",
      {
        ...item,
        store: ctx.store,
        order,
        status,
        snapshot: JSON.stringify(item),
      },
      t,
    );
    const id = await lastId(t);
    appended.push({ id, snapshot: item });
    for (const topping of item.toppings)
      await query(
        "INSERT INTO order_item_toppings(store_id,order_item_id,topping_id,qty,unit_price_vnd,snapshot_json) VALUES($store,$id,$toppingId,$qty,$price,$snapshot)",
        { store: ctx.store, id, ...topping, snapshot: JSON.stringify(topping) },
        t,
      );
    await history(t, ctx, order, id, null, status);
  }
  if (status === "QUEUED") await reserve(t, ctx, appended);
}
export async function create(t, ctx, data) {
  const { store, actor } = ctx;
  const session = data.tableSessionId ?? null;
  if (session)
    conflict(
      await one(
        "SELECT id FROM table_sessions WHERE store_id=$store AND id=$session AND status='OPEN' FOR UPDATE",
        { store, session },
        t,
      ),
    );
  const bill = await quote(store, data.items, t);
  conflict(
    data.expectedTotal === undefined || data.expectedTotal === bill.total,
  );
  const code = "AC-" + randomUUID().toUpperCase();
  await query(
    "INSERT INTO orders(store_id,created_by,code,type,table_session_id,status,subtotal_vnd,total_vnd) VALUES($store,$actor,$code,$type,$session,'PENDING',$total,$total)",
    { store, actor, code, type: data.type, session, total: bill.total },
    t,
  );
  const id = await lastId(t);
  await append(t, ctx, id, bill.items, "PENDING");
  await history(t, ctx, id, null, null, "PENDING");
  await emit(t, ctx, "order.created", id, 1);
  return details(ctx, id, t);
}
export function aggregate(states) {
  const active = states.filter((s) => s !== "CANCELLED");
  if (!active.length) return "CANCELLED";
  if (active.includes("PENDING")) return "PENDING";
  if (active.includes("PREPARING")) return "PREPARING";
  if (active.includes("QUEUED")) return "CONFIRMED";
  if (active.includes("READY")) return "READY";
  return "SERVED";
}
async function recalc(t, ctx, o, reason = null, complete = false) {
  const rows = await query(
    "SELECT status,qty,unit_price_vnd FROM order_items WHERE order_id=$id ORDER BY id FOR UPDATE",
    { id: o.id },
    t,
  );
  const total = money(
    rows.reduce(
      (sum, r) =>
        r.status === "CANCELLED" ? sum : sum + r.qty * Number(r.unit_price_vnd),
      0,
    ),
  );
  const status = complete ? "COMPLETED" : aggregate(rows.map((r) => r.status));
  if (status !== o.status)
    await history(t, ctx, o.id, null, o.status, status, reason);
  await query(
    "UPDATE orders SET status=$status,version=version+1,total_vnd=$total-discount_vnd,subtotal_vnd=$total WHERE id=$id",
    { status, id: o.id, total },
    t,
  );
  await emit(t, ctx, "order.updated", o.id, o.version + 1, { status });
  return details(ctx, o.id, t);
}
export async function action(t, ctx, id, op, data) {
  const o = await locked(t, ctx, id);
  conflict(
    o.version === data.version &&
      !["COMPLETED", "CANCELLED"].includes(o.status),
  );
  if (op === "complete") {
    conflict(o.status === "SERVED" && o.payment_status === "PAID");
    const result = await recalc(t, ctx, o, null, true);
    await earn(t, ctx, { ...o, status: "COMPLETED" });
    return result;
  }
  await mutable(t, o);
  if (op === "items") {
    const more = await quote(ctx.store, data.items, t);
    conflict(
      data.expectedTotal === undefined || more.total === data.expectedTotal,
    );

    await append(
      t,
      ctx,
      id,
      more.items,
      o.status === "PENDING" ? "PENDING" : "QUEUED",
    );
  } else {
    const rows = await query(
      "SELECT id,status,product_snapshot_json snapshot FROM order_items WHERE order_id=$id ORDER BY id FOR UPDATE",
      { id },
      t,
    );
    const active = rows.filter((r) => r.status !== "CANCELLED");
    if (op === "confirm") {
      conflict(o.status === "PENDING");
      const snapshots = active.map((r) => r.snapshot);

      const latest = await quote(
        ctx.store,
        snapshots.map(
          ({ productId, variantId, toppings, qty, note, options }) => ({
            productId,
            variantId,
            qty,
            note,
            options,
            toppings: toppings.map(({ toppingId, qty }) => ({
              toppingId,
              qty,
            })),
          }),
        ),
        t,
        true,
      );
      const updated = latest.items.some(
        (v, i) =>
          v.unitPrice !== snapshots[i].unitPrice ||
          v.toppings.some(
            (x) =>
              x.price !==
              snapshots[i].toppings.find((y) => y.toppingId === x.toppingId)
                ?.price,
          ),
      );
      if (updated || data.prices) {
        check(
          data.prices?.length === active.length &&
            latest.items.every((v, i) => data.prices[i] === v.unitPrice),
          409,
          "PRICE_CHANGED",
          "Giá đã đổi. Vui lòng xem lại giá trước khi gửi.",
        );
      }
      await reserve(t, ctx, active);
      if (updated) {
        for (const [i, item] of latest.items.entries()) {
          const key = active[i].id;
          await query(
            "UPDATE order_items SET unit_price_vnd=$price,product_snapshot_json=$snapshot WHERE id=$key",
            { price: item.unitPrice, snapshot: JSON.stringify(item), key },
            t,
          );
          for (const x of item.toppings)
            await query(
              "UPDATE order_item_toppings SET unit_price_vnd=$price,snapshot_json=$snapshot WHERE order_item_id=$key AND topping_id=$toppingId",
              { ...x, key, snapshot: JSON.stringify(x) },
              t,
            );
        }
        await history(
          t,
          ctx,
          id,
          null,
          o.status,
          o.status,
          "Xác nhận lại giá " + latest.total + " ₫",
        );
      }
    } else {
      conflict(active.every((r) => ["PENDING", "QUEUED"].includes(r.status)));
      await finish(
        t,
        ctx,
        active.filter((r) => r.status === "QUEUED"),
        "RELEASE",
        data.reason,
      );
    }
    for (const row of rows.filter((r) => r.status !== "CANCELLED")) {
      conflict(["PENDING", "QUEUED"].includes(row.status));
      const status = op === "confirm" ? "QUEUED" : "CANCELLED";
      await query(
        "UPDATE order_items SET status=$status,version=version+1 WHERE id=$item",
        { status, item: row.id },
        t,
      );
      await history(t, ctx, id, row.id, row.status, status, data.reason);
    }
  }
  return recalc(t, ctx, o, data.reason);
}
export async function transition(t, ctx, item, op, data, orderId) {
  const { store } = ctx;
  const info = await one(
    "SELECT order_id FROM order_items WHERE store_id=$store AND id=$item",
    { store, item },
    t,
  );
  found(info && (!orderId || orderId === info.order_id));
  const o = await locked(t, ctx, info.order_id);
  const row = await one(
    "SELECT status,version,product_snapshot_json snapshot FROM order_items WHERE id=$item FOR UPDATE",
    { item },
    t,
  );
  const [allowed, status] = {
    start: [["QUEUED"], "PREPARING"],
    ready: [["PREPARING"], "READY"],
    serve: [["READY"], "SERVED"],
    cancel: [["PENDING", "QUEUED", "PREPARING", "READY"], "CANCELLED"],
  }[op];
  conflict(row.version === data.version && allowed.includes(row.status));
  if (op === "cancel") await mutable(t, o);
  if (row.status === "QUEUED")
    await finish(
      t,
      ctx,
      [{ id: item }],
      op === "start" ? "CONSUME" : "RELEASE",
      data.reason,
    );
  else if (op === "cancel" && row.status !== "PENDING")
    await finish(t, ctx, [{ id: item }], "WASTE", data.reason);
  await query(
    "UPDATE order_items SET status=$status,version=version+1 WHERE id=$item",
    { status, item },
    t,
  );
  await history(t, ctx, o.id, item, row.status, status, data.reason);
  await emit(t, ctx, "item.status", item, row.version + 1, {
    status,
    orderId: o.id,
  });
  const result = await recalc(t, ctx, o, data.reason);
  return op === "cancel"
    ? result
    : { id: item, status, version: row.version + 1 };
}
