import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { query, one } from "../src/modules/auth/repository.js";
import { lastId } from "../src/modules/orders/events.js";
import { createStock } from "../src/modules/inventory/ledger.js";
import {
  savePO,
  advance,
  receipt,
  confirm,
  getPO,
} from "../src/modules/inventory/purchase.js";
import { reconcile } from "../src/modules/inventory/stock.js";
const t = await db.transaction();
try {
  const c = {
    ...(await one(
      "SELECT id actor,store_id store FROM users WHERE email='owner@aroma.test'",
      {},
      t,
    )),
    requestId: randomUUID(),
  };
  await query(
    "INSERT INTO suppliers(store_id,code,name) VALUES($store,'SUPQA','QA')",
    c,
    t,
  );
  const supplierId = await lastId(t);
  await query(
    "INSERT INTO ingredients(store_id,code,name,base_unit,allergen_json) VALUES($store,'QA','QA','g',JSON_ARRAY())",
    c,
    t,
  );
  const stockItemId = await createStock(t, c.store, "g", await lastId(t));
  const po = await savePO(t, c, null, {
    supplierId,
    lines: [{ stockItemId, qty: "100", unitPrice: "11" }],
  });
  assert.equal(Number(po.total), 1100);
  await advance(t, c, po.id, { version: 1 }, "order");
  for (const [lotCode, qty, unitPrice, status] of [
    ["QA1", "40", "10", "PARTIAL"],
    ["QA2", "60", "15", "RECEIVED"],
  ]) {
    const current = await getPO(t, c, po.id);
    const r = await receipt(t, c, po.id, {
      version: current.version,
      lines: [{ itemId: po.lines[0].id, qty, unitPrice, lotCode }],
    });
    assert.equal((await confirm(t, c, r.id, r)).status, status);
    await assert.rejects(confirm(t, c, r.id, r), { status: 409 });
  }
  const b = await one(
    "SELECT on_hand,average_cost FROM stock_balances WHERE stock_item_id=$stockItemId",
    { stockItemId },
    t,
  );
  assert.equal(Number(b.on_hand), 100);
  assert.equal(Number(b.average_cost), 13);
  assert.deepEqual(await reconcile(c.store, t), []);
  console.log(
    "T26 partial, complete, duplicate guard, weighted cost and ledger passed",
  );
} finally {
  await t.rollback();
  await db.close();
}
