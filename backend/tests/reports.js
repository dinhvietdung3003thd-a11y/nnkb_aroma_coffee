import { sheet } from "../src/modules/reports/export.js";
import { kinds, rows, profit } from "../src/modules/reports/metrics.js";
import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { query, one } from "../src/modules/auth/repository.js";
import { lastId } from "../src/modules/orders/events.js";
import { range, totals, grouped } from "../src/modules/reports/sales.js";
const t = await db.transaction();
try {
  const { store } = await one(
    "SELECT id store FROM stores WHERE code='AROMA'",
    {},
    t,
  );
  const b = range(store, { from: "2038-01-01", to: "2038-01-03" });
  assert.equal(b.start.toISOString(), "2037-12-31T17:00:00.000Z");
  const code = randomUUID();
  await query(
    "INSERT INTO orders(store_id,code,type,status,payment_status,subtotal_vnd,discount_vnd,total_vnd) VALUES($store,$code,'TAKEAWAY','COMPLETED','PARTIALLY_REFUNDED',125000,5000,120000)",
    { store, code },
    t,
  );
  const order = await lastId(t);
  for (const [provider, type, amount, time] of [
    ["CASH", "CAPTURE", 20000, "2037-12-31 17:00:00"],
    ["PAYOS", "CAPTURE", 100000, "2038-01-01 16:59:59.999999"],
    ["CASH", "REFUND", 20000, "2038-01-01 17:00:00"],
  ]) {
    const billCode = code + provider;
    if (type === "CAPTURE")
      await query(
        "INSERT INTO bills(store_id,code,order_id,total_vnd,status) VALUES($store,$billCode,$order,$amount,'PAID')",
        { store, billCode, order, amount },
        t,
      );
    const { id: bill } = await one(
      "SELECT id FROM bills WHERE code=$billCode AND store_id=$store",
      { store, billCode },
      t,
    );
    await query(
      "INSERT INTO payment_transactions(store_id,provider,type,status,amount_vnd,occurred_at,external_ref) VALUES($store,$provider,$type,'VERIFIED',$amount,$time,$ref)",
      { store, provider, type, amount, time, ref: randomUUID() },
      t,
    );
    const txn = await lastId(t);
    await query(
      "INSERT INTO payment_allocations(store_id,transaction_id,bill_id,allocated_vnd) VALUES($store,$txn,$bill,$amount)",
      { store, txn, bill, amount },
      t,
    );
  }
  const result = await totals(t, b);
  const table = { data: await grouped(t, b, "revenue"), meta: b };
  const csv = (await sheet("csv", table)).toString();
  assert(csv.includes("120000") && csv.includes("-20000"));
  assert.equal((await sheet("xlsx", table)).subarray(0, 2).toString(), "PK");

  await query(
    "INSERT INTO expenses(store_id,category,amount_vnd,occurred_at,note,created_by,approval_status) SELECT store_id,'Test',15000,$start,'QA',id,'APPROVED' FROM users WHERE store_id=$store LIMIT 1",
    b,
    t,
  );
  assert.equal(Number((await profit(t, b)).operatingProfit), 85000);
  for (const kind of kinds.options) await rows(t, b, kind);
  assert.deepEqual(
    ["gross", "discount", "refunds", "net", "ordersCount", "aov"].map((k) =>
      Number(result[k]),
    ),
    [125000, 5000, 20000, 100000, 1, 100000],
  );
  assert.deepEqual(
    (await grouped(t, b, "revenue")).map((r) => Number(r.net)),
    [120000, -20000],
  );
  assert.equal(
    Number(
      (await totals(t, range(store, { from: b.from, to: "2038-01-02" }))).net,
    ),
    120000,
  );
  assert.equal(
    Number((await totals(t, { ...b, method: "PAYOS" })).net),
    100000,
  );
  for (const k of [
    "hourly",
    "customers",
    "employees",
    "shifts",
    "orders",
    "methods",
  ])
    assert((await grouped(t, b, k)).length);
  console.log(
    "T33 split cash & QR gross 125000 discount 5000 refund 20000 net 100000. T44 UTC+7 boundary passed",
  );
} finally {
  await t.rollback();
  await db.close();
}
