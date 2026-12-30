import { query, one, transaction } from "../auth/repository.js";
export const day = (date, n = 0) =>
  new Date(Date.parse(date) + n * 86400000).toISOString().slice(0, 10);
export const today = () =>
  new Date(Date.now() + 25200000).toISOString().slice(0, 10);
export async function observe() {
  await query(
    "INSERT INTO demand_observations(store_id,variant_id,business_date,stockout) SELECT store_id,id,DATE(UTC_TIMESTAMP()+INTERVAL 7 HOUR),available_qty<=0 FROM product_variants WHERE status='ACTIVE' ON DUPLICATE KEY UPDATE stockout=GREATEST(stockout,available_qty<=0)",
  );
}
export function point(date, observed, sale, calendar, opened) {
  const stockout = observed == null ? null : !!Number(observed);
  const sold = Number(sale?.sold ?? 0);
  const hours = calendar?.hours ?? null;
  return {
    date,
    weekday: new Date(date).getUTCDay(),
    holiday: calendar?.holiday ?? null,
    promotion: sale ? !!Number(sale.promo) : null,
    hours,
    stockout,
    sold,
    qty:
      stockout || hours === 0
        ? null
        : sold || ((opened || hours > 0) && stockout === false ? 0 : null),
  };
}
export async function dataset(store, asOf = day(today(), -1), days = 112) {
  if (asOf >= today() || days < 1 || days > 366) throw Error("Invalid cutoff");
  const from = day(asOf, 1 - days),
    start = new Date(from + "T00:00:00+07:00"),
    end = new Date(day(asOf, 1) + "T00:00:00+07:00");
  const b = { store, from, asOf, start, end };
  return transaction(async (t) => {
    const ids = await query(
      "SELECT v.id FROM product_variants v JOIN products p ON p.id=v.product_id WHERE v.store_id=$store AND v.status='ACTIVE' AND p.status='ACTIVE' AND p.deleted_at IS NULL ORDER BY v.id",
      b,
      t,
    );
    const sales = await query(
      "SELECT DATE_FORMAT(h.created_at+INTERVAL 7 HOUR,'%Y-%m-%d') d,i.variant_id id,SUM(i.qty) sold,MAX(i.discount_vnd>0 OR EXISTS(SELECT 1 FROM promotion_usages u WHERE u.order_id=i.order_id AND u.status='USED' AND u.updated_at<$end)) promo FROM order_status_history h JOIN order_items i ON i.id=h.order_item_id AND i.store_id=h.store_id WHERE h.store_id=$store AND h.to_state='SERVED' AND h.created_at>=$start AND h.created_at<$end GROUP BY d,i.variant_id",
      b,
      t,
    );
    const obs = await query(
      "SELECT variant_id id,DATE_FORMAT(business_date,'%Y-%m-%d') d,stockout FROM demand_observations WHERE store_id=$store AND business_date BETWEEN $from AND $asOf",
      b,
      t,
    );
    const shifts = await query(
      "SELECT DISTINCT DATE_FORMAT(starts_at+INTERVAL 7 HOUR,'%Y-%m-%d') d FROM shifts WHERE store_id=$store AND starts_at>=$start AND starts_at<$end",
      b,
      t,
    );
    const calendar =
      (
        await one(
          "SELECT value_json calendar FROM system_settings WHERE store_id=$store AND `key`='forecast.calendar'",
          b,
          t,
        )
      )?.calendar ?? {};
    const byDate = (rows) => new Map(rows.map((r) => [r.id + "/" + r.d, r]));
    const sold = byDate(sales),
      stock = byDate(obs),
      opened = new Set(shifts.map((r) => r.d));
    return ids.map(({ id }) => ({
      variantId: id,
      history: Array.from({ length: days }, (_, i) => {
        const date = day(from, i),
          k = id + "/" + date;
        return point(
          date,
          stock.get(k)?.stockout,
          sold.get(k),
          calendar[date],
          opened.has(date),
        );
      }),
    }));
  });
}
