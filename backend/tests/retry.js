import { Queue } from "bullmq";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { one, query } from "../src/modules/auth/repository.js";
import { failed } from "../src/modules/search/events.js";
const queue = new Queue("aroma-qa-" + randomUUID(), {
  connection: {
    host: "127.0.0.1",
    port: 1,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
    retryStrategy: () => null,
  },
});
queue.on("error", () => {});
const event = randomUUID();
try {
  const product = await one(
    "SELECT id,store_id FROM products WHERE code='SP001' LIMIT 1",
  );
  await query(
    "INSERT INTO outbox_events(store_id,event_id,aggregate_type,aggregate_id,version,event_type,payload_json,status,attempts) VALUES($store_id,$event,'product',$id,1,'search.product',JSON_OBJECT(),'QUEUED',1)",
    { ...product, event },
  );
  const read = () =>
    one("SELECT id,status,attempts FROM outbox_events WHERE event_id=$event", {
      event,
    });
  const row = await read();
  await assert.rejects(queue.add("test", { id: row.id }));
  await failed(row);
  assert.equal((await read()).status, "PENDING");
  for (let i = 0; i < 60; i++) {
    if ((await read()).status === "SENT") break;
    await new Promise((resolve) => setTimeout(resolve, 300));
  }
  assert.equal((await read()).status, "SENT");
  console.log("Isolated queue offline, durable retry and delivery passed");
} finally {
  try {
    await queue.disconnect();
  } catch (e) {
    assert.equal(e.code, "ECONNREFUSED");
  } finally {
    await db.close();
  }
}
