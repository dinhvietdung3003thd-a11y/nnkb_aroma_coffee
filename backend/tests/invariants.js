import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { query } from "../src/modules/auth/repository.js";
try {
  for (const sql of [
    "SELECT id FROM stock_balances WHERE on_hand<reserved OR reserved<0",
    "SELECT bill_id FROM invoices GROUP BY bill_id HAVING COUNT(*)>1",
    "SELECT transaction_id FROM payment_allocations a JOIN payment_transactions t ON a.transaction_id=t.id GROUP BY transaction_id,t.amount_vnd HAVING SUM(allocated_vnd)>t.amount_vnd",
  ])
    assert.deepEqual(await query(sql), []);
  console.log("Stock, invoices, allocation amounts OK");
  for (const sql of [
    "SELECT id FROM products WHERE store_id=1 AND code='SP001'",
    "SELECT id FROM outbox_events WHERE status='PENDING' AND next_retry_at<=UTC_TIMESTAMP() ORDER BY next_retry_at,id LIMIT 50",
    "SELECT id FROM invoices WHERE store_id=1 AND issued_at>=UTC_DATE()",
  ])
    console.log(
      (await query("EXPLAIN " + sql)).map(({ table, type, key, rows }) => ({
        table,
        type,
        key,
        rows,
      })),
    );
} finally {
  await db.close();
}
