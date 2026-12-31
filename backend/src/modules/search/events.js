import { randomUUID } from "node:crypto";
import { one, query, transaction } from "../auth/repository.js";
export async function changed(t, store, entity) {
  const bind = { store, entity, event: randomUUID() };
  await query(
    "INSERT INTO search_sync_state(store_id,entity_type,entity_id,source_version) VALUES($store,'product',$entity,2) ON DUPLICATE KEY UPDATE source_version=source_version+1",
    bind,
    t,
  );
  await query(
    "INSERT INTO outbox_events(store_id,event_id,aggregate_type,aggregate_id,version,event_type,payload_json) SELECT store_id,$event,'product',entity_id,source_version,'search.product',JSON_OBJECT() FROM search_sync_state WHERE store_id=$store AND entity_id=$entity AND entity_type='product'",
    bind,
    t,
  );
}
export async function publish(t, store, type, key) {
  if (type === "product") return changed(t, store, key);
  if (type === "product_variants") {
    const row = await one(
      "SELECT product_id FROM product_variants WHERE store_id=$store AND id=$key",
      { store, key },
      t,
    );
    return changed(t, store, row.product_id);
  }
  if (!["category", "toppings"].includes(type)) return;
  await query(
    "INSERT INTO outbox_events(store_id,event_id,aggregate_type,aggregate_id,version,event_type,payload_json) VALUES($store,$event,$type,$key,1,'search.fanout',JSON_OBJECT())",
    { store, event: randomUUID(), type, key },
    t,
  );
}
export async function claim(ready = true) {
  return transaction(async (t) => {
    const row = await one(
      "SELECT id,event_id,attempts FROM outbox_events WHERE (event_type='search.reindex' OR ($ready AND event_type IN ('search.product','search.fanout'))) AND ((status='PENDING' AND next_retry_at<=UTC_TIMESTAMP(6)) OR (status='QUEUED' AND lease_until<UTC_TIMESTAMP(6))) ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED",
      { ready },
      t,
    );
    if (!row) return;
    await query(
      "UPDATE outbox_events SET status='QUEUED',attempts=attempts+1,lease_until=UTC_TIMESTAMP(6)+INTERVAL IF(event_type='search.reindex',1800,90) SECOND WHERE id=$id",
      row,
      t,
    );
    return { ...row, attempts: row.attempts + 1 };
  });
}
export async function failed(event) {
  await query(
    "UPDATE outbox_events SET status=IF(attempts>=8,'DLQ','PENDING'),lease_until=NULL,next_retry_at=TIMESTAMPADD(SECOND,LEAST(300,POW(2,attempts)),UTC_TIMESTAMP(6)) WHERE id=$id AND attempts=$attempts AND status='QUEUED'",
    event,
  );
}
export async function fanout(event) {
  return transaction(async (t) => {
    const row = await one(
      "SELECT * FROM outbox_events WHERE id=$id AND attempts=$attempts AND status='QUEUED' FOR UPDATE",
      event,
      t,
    );
    if (!row) return;
    const store = row.store_id;
    const rows = await query(
      row.aggregate_type === "category"
        ? "SELECT id FROM products WHERE store_id=$store AND category_id=$key AND id>$last ORDER BY id LIMIT 100"
        : "SELECT product_id id FROM product_toppings WHERE store_id=$store AND topping_id=$key AND product_id>$last ORDER BY product_id LIMIT 100",
      { store, key: row.aggregate_id, last: row.payload_json.last || "0" },
      t,
    );
    for (const item of rows) await changed(t, store, item.id);
    await query(
      "UPDATE outbox_events SET status=$status,payload_json=$payload,lease_until=NULL,attempts=0 WHERE id=$id",
      {
        id: row.id,
        status: rows.length === 100 ? "PENDING" : "SENT",
        payload: JSON.stringify({ last: rows.at(-1)?.id }),
      },
      t,
    );
  });
}
