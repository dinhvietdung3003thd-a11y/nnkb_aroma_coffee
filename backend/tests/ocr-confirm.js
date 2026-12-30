import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { db } from "../src/database/index.js";
import { query, one } from "../src/modules/auth/repository.js";
import { lastId } from "../src/modules/orders/events.js";
import { confirm } from "../src/modules/ocr/draft.js";
import { masters, propose, validate } from "../src/modules/ocr/review.js";
import { getPO } from "../src/modules/inventory/purchase.js";
const t = await db.transaction();
try {
  const ctx = await one(
    "SELECT id actor,store_id store FROM users WHERE email='owner@aroma.test'",
    {},
    t,
  );
  ctx.user = { permissions: ["ai.ocr", "purchase.manage"] };
  ctx.requestId = randomUUID();
  const code = randomUUID();
  await query(
    "INSERT INTO suppliers(store_id,code,name) VALUES($store,$code,$code)",
    { ...ctx, code },
    t,
  );
  const master = await masters(t, ctx.store);
  const candidate = propose(
    {
      supplierName: code,
      invoiceNumber: code,
      invoiceDate: "2026-11-21",
      currency: "VND",
      subtotal: 150000,
      tax: 10000,
      total: 160000,
      rows: [
        {
          description: "CF",
          quantity: "1,5",
          unit: "kg",
          unitPriceVnd: 100000,
          amountVnd: 150000,
        },
      ],
    },
    master,
  );
  await query(
    "INSERT INTO ai_jobs(store_id,user_id,status,type,input_ref,sha256,size_bytes,media_type,options_json,expires_at) VALUES($store,$actor,'SUCCEEDED','OCR',$code,SHA2($code,256),1,'image/png',JSON_OBJECT(),UTC_TIMESTAMP()+INTERVAL 1 DAY)",
    { ...ctx, code },
    t,
  );
  await query(
    "INSERT INTO ocr_drafts(store_id,job_id,reviewed_json) VALUES($store,$job,$doc)",
    { ...ctx, job: await lastId(t), doc: JSON.stringify(candidate) },
    t,
  );
  const draft = await lastId(t);
  const balances = () =>
    query(
      "SELECT * FROM stock_balances WHERE store_id=$store ORDER BY stock_item_id",
      ctx,
      t,
    );
  const before = await balances();
  await assert.rejects(
    confirm({ ...ctx, user: { permissions: ["ai.ocr"] } }, t, draft, 1),
    (e) => e.status === 403,
  );
  await assert.rejects(
    confirm({ ...ctx, actor: "0" }, t, draft, 1),
    (e) => e.status === 404,
  );
  const result = await confirm(ctx, t, draft, 1);
  const po = await getPO(t, ctx, result.purchaseOrderId);
  assert.equal(po.status, "DRAFT");
  assert.equal(Number(po.total), 150000);
  assert.equal(Number(po.lines[0].qty), 1500);
  assert.equal(po.receipts.length, 0);
  await assert.rejects(confirm(ctx, t, draft, 1), (e) => e.status === 409);
  assert(
    (await validate(t, ctx.store, candidate, master)).issues.some((m) =>
      m.includes("đã có"),
    ),
  );
  assert.deepEqual(await balances(), before);
  console.log("T36 job owner, role, duplicate, DRAFT only, unchanged stock OK");
} finally {
  await t.rollback();
  await db.close();
}
