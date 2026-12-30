import { randomUUID } from "node:crypto";
import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { one, query } from "../src/modules/auth/repository.js";
import { processInvoice } from "../src/modules/ocr/extract.js";
import { inspect } from "../src/modules/ocr/scan.js";
const key = randomUUID();
try {
  const before = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  await assert.rejects(inspect(Buffer.from("%PDF-")), (e) => e.status === 503);
  process.env.NODE_ENV = before;
  await query(
    "INSERT INTO ai_jobs(store_id,user_id,type,input_ref,sha256,size_bytes,media_type,options_json,expires_at) SELECT store_id,id,'OCR',$key,REPEAT('0',64),1,'image/png',JSON_OBJECT(),UTC_TIMESTAMP()+INTERVAL 1 DAY FROM users WHERE email='owner@aroma.test'",
    { key },
  );
  const row = await one("SELECT id FROM ai_jobs WHERE input_ref=$key", { key });
  for (let i = 1; i <= 3; i++) {
    await query(
      "UPDATE ai_jobs SET available_at=UTC_TIMESTAMP() WHERE input_ref=$key",
      { key },
    );
    await processInvoice(row.id, async () => {
      throw Error("offline");
    });
    const current = await one(
      "SELECT status,attempts FROM ai_jobs WHERE input_ref=$key",
      { key },
    );
    assert.equal(current.attempts, i);
    assert.equal(current.status, i === 3 ? "FAILED" : "QUEUED");
  }
  console.log(
    "3 attempts then FAILED. Missing production scanner fails closed",
  );
} finally {
  await query("DELETE FROM ai_jobs WHERE input_ref=$key", { key });
  await db.close();
}
