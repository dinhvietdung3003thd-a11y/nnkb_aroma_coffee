import { db } from "../../database/index.js";
import { alias, createIndex } from "./index.js";
import { one, query } from "../auth/repository.js";
import { writeBatch } from "./snapshot.js";

export async function rebuild(es) {
  const conn = await db.connectionManager.getConnection({ type: "WRITE" });
  try {
    const [[row]] = await conn
      .promise()
      .query("SELECT GET_LOCK('aroma.search.rebuild',0) acquired");
    if (Number(row.acquired) !== 1) throw Error("Reindex already running");
    try {
      const index =
        alias + "-v2-" + new Date().toISOString().replace(/\D/g, "");
      async function replay(cursor) {
        while (true) {
          const changes = await query(
            "SELECT id,store_id,aggregate_id FROM outbox_events WHERE event_type='search.product' AND id>$cursor ORDER BY id LIMIT 100",
            { cursor },
          );
          if (!changes.length) return cursor;
          for (const store of new Set(changes.map((r) => r.store_id)))
            await writeBatch(
              es,
              index,
              store,
              changes
                .filter((c) => c.store_id === store)
                .map((c) => c.aggregate_id),
            );
          cursor = changes.at(-1).id;
        }
      }

      await createIndex(es, index);
      let cursor = (
        await one(
          "SELECT CAST(COALESCE(MAX(id),0) AS CHAR) last_id FROM outbox_events",
        )
      ).last_id;
      for (const { id: store } of await query("SELECT id FROM stores")) {
        let last = "0";
        for (;;) {
          const rows = await query(
            "SELECT id FROM products WHERE store_id=$store AND id>$last ORDER BY id LIMIT 200",
            { store, last },
          );
          if (!rows.length) break;
          await writeBatch(
            es,
            index,
            store,
            rows.map((r) => r.id),
          );
          last = rows.at(-1).id;
        }
      }
      cursor = await replay(cursor);
      await es.indices.refresh({ index });
      const count = (await es.count({ index })).count;
      const expected = Number((await one("SELECT COUNT(*) n FROM products")).n);
      if (count !== expected) throw Error("Backfill count mismatch");
      const previous = (await es.indices.existsAlias({ name: alias }))
        ? Object.keys(await es.indices.getAlias({ name: alias }))
        : [];
      await es.indices.updateAliases({
        actions: [
          ...previous.map((index) => ({ remove: { index, alias } })),
          { add: { index, alias, is_write_index: true } },
        ],
      });
      await replay(cursor);
      await es.indices.refresh({ index });
      return { index, previous, count };
    } finally {
      await conn.promise().query("SELECT RELEASE_LOCK('aroma.search.rebuild')");
    }
  } finally {
    await db.connectionManager.releaseConnection(conn);
  }
}
