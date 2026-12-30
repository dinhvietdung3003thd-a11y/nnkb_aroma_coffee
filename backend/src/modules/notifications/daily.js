import { query, one, transaction } from "../auth/repository.js";
import { enqueue } from "./dispatch.js";
export async function daily(t, store, now = new Date()) {
  const date = new Date(now.getTime() + 7 * 3600000).toISOString().slice(0, 10);
  const { value_json: stock = [] } =
    (await one(
      "SELECT value_json FROM system_settings WHERE store_id=$store AND `key`='stock.alerts'",
      { store },
      t,
    )) ?? {};
  const types = new Set(
    stock
      .map(
        (x) =>
          ({
            EXPIRING: "stock.expiring",
            LOW: "stock.low",
            DRIFT: "stock.drift",
          })[x.type],
      )
      .filter(Boolean),
  );
  const flags = await one(
    `SELECT
 EXISTS(SELECT 1 FROM reconciliation_cases WHERE store_id=$store AND status='OPEN') reconcile,
 EXISTS(SELECT 1 FROM shifts WHERE store_id=$store AND status='CLOSED' AND variance<>0) variance,
 EXISTS(SELECT 1 FROM shifts WHERE store_id=$store AND status='OPEN' AND starts_at<$now-INTERVAL 12 HOUR) overdue,
 EXISTS(SELECT 1 FROM outbox_events WHERE store_id=$store AND event_type IN ('search.product','search.fanout') AND status='DLQ') searchFailure,
 NOT EXISTS(SELECT 1 FROM system_settings WHERE store_id=$store AND \`key\`='backup.lastSuccess' AND updated_at>$now-INTERVAL 24 HOUR) backupMissing`,
    { store, now },
    t,
  );
  for (const [flag, type] of Object.entries({
    reconcile: "payment.reconcile",
    variance: "shift.variance",
    overdue: "shift.overdue",
    searchFailure: "search.failed",
    backupMissing: "backup.failed",
  }))
    if (Number(flags[flag])) types.add(type);
  types.add("report.daily");
  const events = [];
  for (const type of types)
    events.push(await enqueue(t, store, type, store, date));
  return events;
}
export function monitorDaily() {
  let stopped = false,
    timer;
  async function run() {
    try {
      for (const { id } of await query(
        "SELECT id FROM stores WHERE status='ACTIVE'",
      ))
        await transaction((t) => daily(t, id));
    } catch {
      console.error("notification.daily.failed");
    }
    if (!stopped) timer = setTimeout(run, 15 * 60000);
  }
  run();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
