import { statfs } from "node:fs/promises";
import { db } from "./database/index.js";
import { one } from "./modules/auth/repository.js";
export function observe(io) {
  async function sample() {
    const disk = await statfs("/srv/storage");
    const pool = db.connectionManager.pool;
    const row = await one(`SELECT
(SELECT COUNT(*) FROM webhook_events WHERE status IN ('UNMATCHED','REJECTED') AND received_at>UTC_TIMESTAMP()-INTERVAL 5 MINUTE) webhook,
(SELECT COUNT(*) FROM reconciliation_cases WHERE status='OPEN') unmatched,
(SELECT COUNT(*) FROM outbox_events WHERE status='DLQ') dlq,
(SELECT COALESCE(TIMESTAMPDIFF(SECOND,MIN(created_at),UTC_TIMESTAMP()),0) FROM outbox_events WHERE status IN ('PENDING','QUEUED')) lagSeconds,
(SELECT COUNT(*) FROM system_settings WHERE \`key\`='stock.alerts' AND JSON_SEARCH(value_json,'one','DRIFT') IS NOT NULL) drift,
(SELECT COUNT(*) FROM stores s WHERE status='ACTIVE' AND NOT EXISTS(SELECT 1 FROM system_settings WHERE store_id=s.id AND \`key\`='backup.lastSuccess' AND updated_at>UTC_TIMESTAMP()-INTERVAL 24 HOUR)) staleBackup`);
    const kds = [...io.sockets.adapter.rooms]
      .filter(([name]) => name.endsWith(":kds"))
      .reduce((n, [, set]) => n + set.size, 0);
    console.info(
      JSON.stringify({
        event: "ops",
        ...row,
        kds,
        waiting: pool.waiting,
        used: pool.using,
        rss: process.memoryUsage().rss,
        freePercent: Math.floor((100 * disk.bavail) / disk.blocks),
      }),
    );
  }
  const run = () =>
    sample().catch(() =>
      console.error(JSON.stringify({ event: "ops.failed" })),
    );
  run();
  const timer = setInterval(run, 60000);
  return () => clearInterval(timer);
}
