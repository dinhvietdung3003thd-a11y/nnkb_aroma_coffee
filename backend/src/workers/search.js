import { Queue, Worker } from "bullmq";
import { connect, alias } from "../modules/search/index.js";
import { writeBatch } from "../modules/search/snapshot.js";
import { claim, failed, fanout } from "../modules/search/events.js";
import { one, query, transaction } from "../modules/auth/repository.js";
import { setTimeout } from "node:timers/promises";
const es = connect();
const connection = {
  host: "redis",
  password: process.env.REDIS_PASSWORD,
  maxRetriesPerRequest: null,
};
const name = "aroma-search";
const queue = new Queue(name, {
  connection: {
    ...connection,
    maxRetriesPerRequest: 1,
    enableOfflineQueue: false,
  },
});
const worker = new Worker(
  name,
  async (job) => {
    const event = job.data;
    try {
      const row = await one(
        "SELECT * FROM outbox_events WHERE id=$id AND attempts=$attempts AND status='QUEUED'",
        event,
      );
      if (!row) return;
      if (row.event_type === "search.fanout") return await fanout(event);
      const [item] = await writeBatch(es, alias, row.store_id, [
        row.aggregate_id,
      ]);
      await transaction(async (t) => {
        await query(
          "UPDATE search_sync_state SET indexed_version=GREATEST(indexed_version,$version),last_error=NULL WHERE store_id=$store AND entity_id=$entity AND entity_type='product'",
          {
            store: row.store_id,
            entity: row.aggregate_id,
            version: item.document.source_version,
          },
          t,
        );
        await query(
          "UPDATE outbox_events SET status='SENT',lease_until=NULL WHERE id=$id AND attempts=$attempts",
          event,
          t,
        );
      });
    } catch (err) {
      await failed(event);
      throw err;
    }
  },
  { connection, concurrency: 4 },
);
for (const source of [queue, worker])
  source.on("error", () =>
    console.error(JSON.stringify({ action: "search.queue.error" })),
  );
for (;;) {
  let event;
  try {
    if (!(await es.indices.existsAlias({ name: alias }))) {
      await setTimeout(5000);
      continue;
    }
    event = await claim();
    if (!event) {
      await setTimeout(400);
      continue;
    }
    await queue.add("sync", event, {
      jobId: event.event_id + "-" + event.attempts,
      removeOnComplete: true,
      removeOnFail: 100,
    });
  } catch {
    if (event) await failed(event).catch(() => {});
    await setTimeout(2500);
  }
}
