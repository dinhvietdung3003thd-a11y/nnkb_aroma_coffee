import { route, enqueue } from "../notifications/dispatch.js";
import { randomUUID } from "node:crypto";
import { query, one } from "../auth/repository.js";
export const lastId = async (t) =>
  (await one("SELECT CAST(LAST_INSERT_ID() AS CHAR) id", {}, t)).id;
export async function emit(t, ctx, type, id, version, data = {}) {
  await enqueue(t, ctx.store, route(type, data), id);
  await query(
    "INSERT INTO outbox_events(store_id,event_id,aggregate_type,aggregate_id,version,event_type,payload_json) VALUES($store,$event,$aggregate,$id,$version,$type,$data)",
    {
      store: ctx.store,
      event: randomUUID(),
      aggregate: type.split(".")[0],
      id,
      version,
      type,
      data: JSON.stringify(data),
    },
    t,
  );
}
export async function history(t, ctx, order, item, from, to, reason = null) {
  await query(
    "INSERT INTO order_status_history(store_id,order_id,order_item_id,from_state,to_state,actor_id,reason) VALUES($store,$order,$item,$from,$to,$actor,$reason)",
    { store: ctx.store, actor: ctx.actor, order, item, from, to, reason },
    t,
  );
}
