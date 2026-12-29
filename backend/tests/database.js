import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
try {
  const [rows] = await db.query(
    "SELECT s.id FROM stores s JOIN system_settings t ON s.id=t.store_id WHERE s.code='AROMA' AND t.`key`='checkout'",
  );
  assert.equal(rows.length, 1);
  assert.equal(typeof rows[0].id, "string");
  for (const [query, errno] of [
    ["INSERT INTO stores(code,name) VALUES ('AROMA','Test')", 1062],
    [
      "INSERT INTO stores(code,name,currency) VALUES ('BAD','Test','USD')",
      3819,
    ],
    [
      "INSERT INTO system_settings(store_id,`key`,value_json) VALUES (0,'test','{}')",
      1452,
    ],
    [
      "INSERT INTO system_settings(store_id,`key`,value_json) SELECT id,'checkout','{}' FROM stores WHERE code='AROMA'",
      1062,
    ],
  ])
    await assert.rejects(db.query(query), (e) => e.original?.errno === errno);
  console.log("Seed, BIGINT, uniqueness, currency and FK checks passed");
} finally {
  await db.close();
}
