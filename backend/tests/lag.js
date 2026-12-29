import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";
import { db } from "../src/database/index.js";
import { one, query, transaction } from "../src/modules/auth/repository.js";
import { changed } from "../src/modules/search/events.js";
try {
  const { id: store } = await one("SELECT id FROM stores WHERE code='AROMA'");
  const rows = await query(
    "SELECT id FROM products WHERE store_id=$store AND code REGEXP '^SP0[0-9]{2}$' ORDER BY id LIMIT 20",
    { store },
  );
  assert.equal(rows.length, 20);
  const { watermark } = await one(
    "SELECT CAST(COALESCE(MAX(id),0) AS CHAR) watermark FROM outbox_events",
  );
  await transaction(async (t) => {
    for (const row of rows) await changed(t, store, row.id);
  });
  for (let i = 0; i < 150; i++) {
    const times = await query(
      "SELECT TIMESTAMPDIFF(MICROSECOND,created_at,updated_at)/1000 lag_ms FROM outbox_events WHERE store_id=$store AND id>$watermark AND status='SENT' AND event_type='search.product' ORDER BY lag_ms",
      { store, watermark },
    );
    if (times.length >= 20) {
      console.log("20 events, p95 commit-to-SENT ms", Number(times[18].lag_ms));
      break;
    }
    assert(i < 149, "Not delivered");
    await setTimeout(300);
  }
} finally {
  await db.close();
}
