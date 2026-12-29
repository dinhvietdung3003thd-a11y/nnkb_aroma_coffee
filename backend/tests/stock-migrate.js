import { db } from "../src/database/index.js";
import { one } from "../src/modules/auth/repository.js";
import { reconcile } from "../src/modules/inventory/stock.js";
import { seedInventory } from "../seeders/inventory.js";
import assert from "node:assert/strict";
const t = await db.transaction();
try {
  const { id: store } = await one(
    "SELECT id FROM stores WHERE code='AROMA'",
    {},
    t,
  );
  await seedInventory(t);
  await seedInventory(t);
  assert.deepEqual(await reconcile(store, t), []);
  const r = await one(
    "SELECT COUNT(*) n FROM order_items i WHERE i.status='QUEUED' AND NOT EXISTS(SELECT 1 FROM inventory_reservations h WHERE h.order_item_id=i.id AND h.status='RESERVED')",
    {},
    t,
  );
  assert.equal(Number(r.n), 0);
  console.log("Seed replay, no lost queued lines, balances verified");
} finally {
  await t.rollback();
  await db.close();
}
