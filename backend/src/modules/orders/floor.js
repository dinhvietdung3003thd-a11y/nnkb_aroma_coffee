import { mutable } from "./mutable.js";
import { query, one } from "../auth/repository.js";
import { found, conflict, record } from "../catalog/service.js";
import { emit, lastId, history } from "./events.js";
const activeBooking =
  "status='CONFIRMED' AND start_at<=UTC_TIMESTAMP() AND end_at>UTC_TIMESTAMP()";
export function floor(store, t) {
  return query(
    "SELECT b.id,b.area_id areaId,b.code,b.capacity,b.qr_public_code qrPublicCode,b.version,s.id sessionId,s.version sessionVersion,CASE WHEN s.status='OPEN' AND EXISTS(SELECT 1 FROM orders o JOIN bills i ON i.order_id=o.id WHERE o.table_session_id=s.id AND i.status IN ('LOCKED','RECONCILIATION_REQUIRED')) THEN 'WAITING_PAYMENT' WHEN s.status='OPEN' THEN 'OCCUPIED' WHEN s.id IS NULL AND b.status='FREE' AND EXISTS(SELECT 1 FROM reservations WHERE table_id=b.id AND " +
      activeBooking +
      ") THEN 'RESERVED' ELSE COALESCE(s.status,b.status) END status FROM tables b JOIN areas a ON b.area_id=a.id LEFT JOIN table_sessions s ON b.id=s.active_table_key WHERE b.store_id=$store AND a.status='ACTIVE' ORDER BY a.sort_order,b.code",
    { store },
    t,
  );
}
export async function lockTable(t, store, id, entering = true) {
  const row = await one(
    "SELECT b.* FROM tables b JOIN areas a ON a.id=b.area_id WHERE b.id=$id AND b.store_id=$store AND a.status='ACTIVE' FOR UPDATE",
    { store, id },
    t,
  );
  found(row);
  conflict(row.status === "FREE");
  if (entering)
    conflict(
      !(await one(
        "SELECT id FROM reservations WHERE table_id=$id AND " +
          activeBooking +
          " LIMIT 1 FOR UPDATE",
        { id },
        t,
      )),
    );
  return row;
}
async function notify(t, ctx, id) {
  await query("UPDATE tables SET version=version+1 WHERE id=$id", { id }, t);
  const row = await one("SELECT version FROM tables WHERE id=$id", { id }, t);
  await emit(t, ctx, "table.updated", id, row.version);
}
export async function open(t, ctx, table) {
  const { store, actor } = ctx;
  await lockTable(t, store, table);
  conflict(
    !(await one(
      "SELECT id FROM table_sessions WHERE active_table_key=$table FOR UPDATE",
      { table },
      t,
    )),
  );
  await query(
    "INSERT INTO table_sessions(store_id,table_id,opened_by,status,expires_at) VALUES($store,$table,$actor,'OPEN',UTC_TIMESTAMP()+INTERVAL 8 HOUR)",
    { store, actor, table },
    t,
  );
  const id = await lastId(t);
  await notify(t, ctx, table);
  await record(ctx, t, "session", id, "open", null, { table });
  return { id, version: 1 };
}
export async function change(t, ctx, id, action, data) {
  const { store } = ctx;
  const current = await one(
    "SELECT * FROM table_sessions WHERE store_id=$store AND id=$id",
    { store, id },
    t,
  );
  found(current);
  const source = current.table_id;
  const target = data.targetTableId;
  conflict(source !== target);
  const tables = [source, ...(target ? [target] : [])].sort(
    (a, b) => a.length - b.length || a.localeCompare(b),
  );
  for (const key of tables) await lockTable(t, store, key, key === target);
  const locked = await one(
    "SELECT * FROM table_sessions WHERE store_id=$store AND id=$id FOR UPDATE",
    { store, id },
    t,
  );
  conflict(
    locked.status === "OPEN" &&
      locked.table_id === source &&
      locked.version === data.version,
  );
  const dest =
    target &&
    (await one(
      "SELECT * FROM table_sessions WHERE active_table_key=$target FOR UPDATE",
      { target },
      t,
    ));
  const orders = await query(
    "SELECT * FROM orders WHERE store_id=$store AND table_session_id=$id AND status NOT IN ('COMPLETED','CANCELLED') ORDER BY id FOR UPDATE",
    { store, id },
    t,
  );
  if (action === "close") conflict(!orders.length);
  if (action === "move") conflict(!dest);
  if (action === "merge") {
    conflict(dest?.status === "OPEN" && dest.version === data.targetVersion);
    await query(
      "UPDATE table_sessions SET version=version+1,token_hash=NULL WHERE id=$dest",
      { dest: dest.id },
      t,
    );
  }
  for (const o of orders) {
    await mutable(t, o);
    await query(
      "UPDATE orders SET table_session_id=$session,version=version+1 WHERE id=$order",
      { session: dest?.id ?? id, order: o.id },
      t,
    );
    await history(
      t,
      ctx,
      o.id,
      null,
      o.status,
      o.status,
      action + " " + source + " → " + target,
    );
    await emit(t, ctx, "order.updated", o.id, o.version + 1);
  }
  if (action === "move")
    await query(
      "UPDATE table_sessions SET table_id=$target,version=version+1,token_hash=NULL WHERE id=$id",
      { target, id },
      t,
    );
  else
    await query(
      "UPDATE table_sessions SET status=$status,closed_at=UTC_TIMESTAMP(),version=version+1,token_hash=NULL WHERE id=$id",
      { id, status: action === "merge" ? "MERGED" : "CLOSED" },
      t,
    );
  for (const key of tables) await notify(t, ctx, key);
  await record(
    ctx,
    t,
    "session",
    id,
    action,
    { table: source },
    { table: target ?? null },
  );
  return { id: dest?.id ?? id };
}
