import { db } from "../src/database/index.js";
import { one, transaction } from "../src/modules/auth/repository.js";
import { changed } from "../src/modules/search/events.js";
import { connect, alias } from "../src/modules/search/index.js";
import assert from "node:assert/strict";
import { setTimeout } from "node:timers/promises";
const es = connect();
try {
  const { id, store_id: store } = await one(
    "SELECT id,store_id FROM products WHERE code='SP001' LIMIT 1",
  );
  const version = async () =>
    Number(
      (
        await one(
          "SELECT source_version v FROM search_sync_state WHERE store_id=$store AND entity_id=$id AND entity_type='product'",
          { store, id },
        )
      )?.v ?? 1,
    );
  const before = await version();
  await assert.rejects(
    transaction(async (t) => {
      await changed(t, store, id);
      throw Error("rollback");
    }),
    /rollback/,
  );
  assert.equal(await version(), before);
  await transaction((t) => changed(t, store, id));
  const target = await version();
  const start = Date.now();
  for (let i = 0; i < 100; i++) {
    const row = await one(
      "SELECT indexed_version v FROM search_sync_state WHERE store_id=$store AND entity_id=$id AND entity_type='product'",
      { store, id },
    );
    if (Number(row.v) >= target) break;
    await setTimeout(200);
  }
  const key = store + ":" + id;
  const doc = await es.get({ index: alias, id: key });
  assert.equal(doc._source.source_version, target);
  console.log("Index lag ms", Date.now() - start);
  await assert.rejects(
    es.index({
      index: alias,
      id: key,
      document: { active: false },
      version: target - 1,
      version_type: "external_gte",
    }),
    (e) => e.statusCode === 409,
  );
  console.log("Rollback, worker delivery and stale write rejection passed");
} finally {
  await es.close();
  await db.close();
}
