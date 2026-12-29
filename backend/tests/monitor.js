import { scanStock } from "../src/workers/stock.js";
import { db } from "../src/database/index.js";
import { one } from "../src/modules/auth/repository.js";
import assert from "node:assert/strict";
try {
  const { id } = await one("SELECT id FROM stores WHERE code='AROMA'");
  const alerts = await scanStock(id);
  assert(!alerts.some((a) => a.type === "DRIFT"));
  const read = () =>
    one(
      "SELECT COUNT(*) n FROM outbox_events WHERE store_id=$id AND event_type='inventory.low'",
      { id },
    );
  const before = await read();
  await scanStock(id);
  assert.equal((await read()).n, before.n);
  console.log("Stock check complete, no ledger drift or repeat alerts");
} finally {
  await db.close();
}
