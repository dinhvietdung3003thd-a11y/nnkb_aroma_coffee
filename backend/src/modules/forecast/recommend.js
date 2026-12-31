import { z } from "zod";
import { query, one, transaction } from "../auth/repository.js";
import { found } from "../catalog/service.js";
import { D } from "../inventory/recipe.js";
import { id, requireValue as check } from "../auth/validator.js";
import { day, today } from "./data.js";
const args = z.strictObject({
  runId: id,
  leadDays: z.coerce.number().int().min(1).max(14).optional(),
  safetyPct: z.coerce.number().min(0).max(100).default(0),
  pack: z.coerce.number().positive().max(1e9).optional(),
  ingredientId: id.optional(),
});
export function amount(row, safetyPct, pack) {
  const demand = new D(row.demand),
    safety = demand.mul(safetyPct).div(100);
  const need = D.max(
    0,
    demand.add(safety).minus(row.available).minus(row.inbound),
  );
  return {
    ...row,
    safety: safety.toFixed(),
    pack,
    suggested: need.div(pack).ceil().mul(pack).toFixed(),
  };
}
export async function recommendations(store, input, existing) {
  const params = args.parse(input);
  const read = async (t) => {
    const run = await one(
      "SELECT f.id,f.horizon,DATE_FORMAT(f.as_of_date,'%Y-%m-%d') asOf,f.data_quality_json warnings FROM forecast_runs f JOIN ai_jobs j ON j.id=f.job_id WHERE f.store_id=$store AND f.id=$runId AND j.status='SUCCEEDED'",
      { store, ...params },
      t,
    );
    found(run);
    const lead = params.leadDays ?? run.horizon;
    check(
      lead <= run.horizon && (!params.pack || params.ingredientId),
      422,
      "RANGE",
      "Kiểm tra kỳ và quy cách nguyên liệu",
    );
    const start = today(),
      end = day(start, lead - 1),
      until = day(run.asOf, run.horizon);
    const warning =
      end > until
        ? "Kỳ đã trôi qua một phần. Chạy dự báo mới để đủ số ngày."
        : null;
    const values = await query(
      `WITH demand AS (
 SELECT l.stock_item_id stock,SUM(v.prediction*CEIL(l.amount_base*(1+l.waste_factor)*1000000)/1000000) demand
 FROM forecast_values v JOIN recipes r ON r.product_variant_id=v.variant_id AND r.status='ACTIVE'
 JOIN recipe_lines l ON l.recipe_id=r.id
 WHERE v.run_id=$runId AND v.store_id=$store AND v.target_date BETWEEN $start AND $end GROUP BY l.stock_item_id)
 SELECT i.id,i.name,i.base_unit unit,d.demand,
 COALESCE((SELECT SUM(on_hand-reserved) FROM stock_lots WHERE stock_item_id=d.stock AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP())),0) available,
 COALESCE((SELECT SUM(l.ordered_qty-l.received_qty) FROM purchase_order_items l JOIN purchase_orders o ON o.id=l.purchase_order_id WHERE l.stock_item_id=d.stock AND o.store_id=$store AND o.status IN ('ORDERED','PARTIAL') AND o.due_at >= UTC_TIMESTAMP() AND o.due_at < $cutoff),0) inbound
 FROM demand d JOIN stock_items s ON s.id=d.stock JOIN ingredients i ON i.id=s.ingredient_id WHERE s.store_id=$store ORDER BY i.name`,
      {
        ...params,
        store,
        start,
        end,
        cutoff: new Date(day(end < until ? end : until, 1) + "T00:00:00+07:00"),
      },
      t,
    );
    return {
      asOf: run.asOf,
      until,
      warning,
      rows: values.map((row) =>
        amount(
          row,
          params.safetyPct,
          row.id === params.ingredientId ? (params.pack ?? 1) : 1,
        ),
      ),
    };
  };
  return existing ? read(existing) : transaction(read);
}
