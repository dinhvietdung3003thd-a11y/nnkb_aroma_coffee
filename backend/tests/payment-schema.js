import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { query, one } from "../src/modules/auth/repository.js";
import { lastId } from "../src/modules/orders/events.js";
const t = await db.transaction();
try {
  const { store, id } = await one(
    "SELECT id,store_id store FROM orders WHERE total_vnd>0 LIMIT 1",
    {},
    t,
  );
  const bind = { store, id };
  const run = (sql) => query(sql, bind, t);
  const bill =
    "INSERT INTO bills(store_id,order_id,code,total_vnd) VALUES($store,$id,'TEST',120000)";
  await run(bill);
  bind.bill = await lastId(t);
  await assert.rejects(run(bill), { name: "SequelizeUniqueConstraintError" });
  const attempt =
    "INSERT INTO payment_attempts(store_id,bill_id,provider,provider_order_code,amount_vnd,status,idempotency_key,bill_version) VALUES($store,$bill,'PAYOS',123,120000,'PENDING','A',1)";
  await run(attempt);
  await assert.rejects(
    run(attempt.replace("123", "124").replace("'A'", "'B'")),
    { name: "SequelizeUniqueConstraintError" },
  );
  const payment =
    "INSERT INTO payment_transactions(store_id,provider,external_ref,type,amount_vnd,status) VALUES($store,'CASH','fixture','CAPTURE',120000,'VERIFIED')";
  await run(payment);
  await assert.rejects(run(payment), {
    name: "SequelizeUniqueConstraintError",
  });
  await assert.rejects(
    run(payment.replace("fixture", "negative").replace("120000", "-1")),
    (e) => e.original?.errno === 3819,
  );
  const invoice =
    "INSERT INTO invoices(store_id,bill_id,invoice_no,snapshot_json,total_vnd) VALUES($store,$bill,'TEST',JSON_OBJECT(),120000)";
  await run(invoice);
  await assert.rejects(run(invoice.replace("TEST", "OTHER")), {
    name: "SequelizeUniqueConstraintError",
  });
  console.log(
    "Unique references, one active attempt, positive amount and invoice per bill passed",
  );
} finally {
  await t.rollback();
  await db.close();
}
