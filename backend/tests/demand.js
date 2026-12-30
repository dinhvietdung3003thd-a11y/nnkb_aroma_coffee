import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { one } from "../src/modules/auth/repository.js";
import {
  observe,
  point,
  dataset,
  today,
  day,
} from "../src/modules/forecast/data.js";
try {
  const { id } = await one("SELECT id FROM stores WHERE code='AROMA'");
  await observe();
  await observe();
  const date = day(today(), -1);
  assert.equal(point(date, 1, { sold: 2 }, null, true).qty, null);
  assert.equal(point(date, null, null, null, true).qty, null);
  assert.equal(point(date, 0, null, null, true).qty, 0);
  assert.equal(
    point(date, 0, { sold: 4, promo: 1 }, { holiday: true, hours: 9 }, true)
      .qty,
    4,
  );
  await assert.rejects(dataset(id, today()));
  const data = await dataset(id);
  assert(data.length);
  for (const item of data) {
    assert.equal(item.history.length, 112);
    assert.equal(item.history.at(-1).date, date);
    assert(item.history.every((d) => d.date < today()));
  }
  assert.doesNotMatch(
    JSON.stringify(data),
    /customer|phone|actor|email|orderId/i,
  );
  console.log("Demand cutoff, stockout and privacy OK", data.length);
} finally {
  await db.close();
}
