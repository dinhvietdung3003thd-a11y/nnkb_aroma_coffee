import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { once } from "../src/modules/catalog/bulk.js";
import { one, query } from "../src/modules/auth/repository.js";
assert.equal(process.env.NODE_ENV, "development");
const ctx = await one(
  "SELECT id actor,store_id store FROM users WHERE email='owner@aroma.test'",
);
const a = randomUUID(),
  b = randomUUID(),
  event = randomUUID();
try {
  await query(
    "INSERT INTO system_settings(store_id,`key`,value_json) VALUES($store,$a,JSON_OBJECT()),($store,$b,JSON_OBJECT())",
    { ...ctx, a, b },
  );
  const gate = Promise.withResolvers();
  let calls = 0;
  const run = (first, second) =>
    once(ctx, "qa.retry", first, {}, async (t) => {
      const change = (k) =>
        query(
          "UPDATE system_settings SET version=version+1 WHERE store_id=$store AND `key`=$k",
          { ...ctx, k },
          t,
        );
      await change(first);
      if (++calls === 2) gate.resolve();
      await gate.promise;
      await change(second);
      return { done: true };
    });
  await Promise.all([run(a, b), run(b, a)]);
  assert.equal(calls, 3);
  await run(a, b);
  assert.equal(calls, 3);
  const versions = await query(
    "SELECT version FROM system_settings WHERE store_id=$store AND `key` IN ($a,$b)",
    { ...ctx, a, b },
  );
  assert.deepEqual(
    versions.map((x) => x.version),
    [3, 3],
  );
  // State left by a publisher exiting after the lease commit, before enqueue.
  await query(
    "INSERT INTO outbox_events(store_id,event_id,aggregate_type,aggregate_id,version,event_type,payload_json,status,attempts,lease_until) SELECT store_id,$event,'product',id,1,'search.product',JSON_OBJECT(),'QUEUED',1,UTC_TIMESTAMP()-INTERVAL 1 SECOND FROM products WHERE store_id=$store AND code='SP001'",
    { ...ctx, event },
  );
  for (let i = 0; i < 90; i++) {
    const row = await one(
      "SELECT status,attempts FROM outbox_events WHERE event_id=$event",
      { event },
    );
    if (row.status === "SENT") {
      assert.ok(row.attempts >= 2);
      break;
    }
    assert.ok(i < 89, "outbox not recovered");
    await delay(500);
  }
  console.log("Deadlock retried once, replay safe, abandoned lease delivered");
} finally {
  await query(
    "DELETE FROM system_settings WHERE store_id=$store AND `key` IN ($a,$b)",
    { ...ctx, a, b },
  );
  await db.close();
}
