import { one, query, transaction } from "../modules/auth/repository.js";
import { emit } from "../modules/orders/events.js";
import { reconcile } from "../modules/inventory/stock.js";
import { updateProducts } from "../modules/inventory/ledger.js";
export async function scanStock(store) {
  return transaction(async (t) => {
    const ctx = { store };
    const rows = await query(
      "SELECT b.stock_item_id id,b.version,COALESCE(i.min_stock,0) minimum,COALESCE(SUM(IF(l.expires_at IS NULL OR l.expires_at>UTC_TIMESTAMP(),l.on_hand-l.reserved,0)),0) available,MAX(l.on_hand>0 AND l.expires_at BETWEEN UTC_TIMESTAMP() AND UTC_TIMESTAMP()+INTERVAL 7 DAY) expiring FROM stock_balances b JOIN stock_items s ON s.id=b.stock_item_id LEFT JOIN ingredients i ON i.id=s.ingredient_id LEFT JOIN stock_lots l ON l.stock_item_id=s.id WHERE b.store_id=$store AND (i.status='ACTIVE' OR i.id IS NULL) GROUP BY b.stock_item_id,b.version,i.min_stock HAVING available<=minimum OR expiring=1",
      ctx,
      t,
    );
    const mismatch = await reconcile(store, t);
    const alerts = [
      ...rows.map((r) => ({
        id: r.id,
        type: Number(r.expiring) ? "EXPIRING" : "LOW",
      })),
      ...mismatch.map((r) => ({ id: r.stockItemId, type: "DRIFT" })),
    ];
    const previous = await one(
      "SELECT id,value_json,version FROM system_settings WHERE store_id=$store AND `key`='stock.alerts' FOR UPDATE",
      ctx,
      t,
    );
    const prior = previous?.value_json ?? [];
    const nextVersion = (previous?.version ?? 0) + 1;
    for (const alert of alerts)
      if (!prior.some((a) => a.id === alert.id && a.type === alert.type))
        await emit(t, ctx, "inventory.low", alert.id, nextVersion, {
          reason: alert.type,
        });
    if (JSON.stringify(prior) !== JSON.stringify(alerts))
      await query(
        "INSERT INTO system_settings(store_id,`key`,value_json) VALUES($store,'stock.alerts',$data) ON DUPLICATE KEY UPDATE value_json=$data,version=version+1",
        { store, data: JSON.stringify(alerts) },
        t,
      );
    const expired = await query(
      "SELECT id,stock_item_id stock FROM stock_lots WHERE store_id=$store AND expires_at<=UTC_TIMESTAMP() AND expiry_processed=0 ORDER BY stock_item_id LIMIT 100 FOR UPDATE SKIP LOCKED",
      ctx,
      t,
    );
    if (expired.length) {
      await updateProducts(
        t,
        store,
        expired.map((r) => r.stock),
      );
      for (const row of expired)
        await query(
          "UPDATE stock_lots SET expiry_processed=1 WHERE id=$id",
          row,
          t,
        );
    }
    return alerts;
  });
}
export function monitor() {
  let timer,
    closed = false;
  async function scan() {
    try {
      for (const { id } of await query(
        "SELECT id FROM stores WHERE status='ACTIVE'",
      ))
        await scanStock(id);
    } catch {
      console.error("Stock monitoring failed");
    }
    if (!closed) timer = setTimeout(scan, 60000);
  }
  scan();
  return () => {
    closed = true;
    clearTimeout(timer);
  };
}
