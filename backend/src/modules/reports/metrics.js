import { z } from "zod";
import { query, one, transaction } from "../auth/repository.js";
import { requireValue as check } from "../auth/validator.js";
import { sales, metadata, grouped, totals, range } from "./sales.js";
import { D } from "../inventory/recipe.js";
export const kinds = z.enum([
  "revenue",
  "hourly",
  "orders",
  "customers",
  "employees",
  "methods",
  "shifts",
  "refunds",
  "profit",
  "payments",
  "products",
  "inventory",
  "suppliers",
  "promotions",
]);
const limit = " LIMIT $limit OFFSET $offset";
const byStore = ["inventory", "suppliers", "profit"];
export async function profit(t, b) {
  const s = await totals(t, b);
  const { expense } = await one(
    "SELECT COALESCE(SUM(amount_vnd),0) expense FROM expenses WHERE store_id=$store AND approval_status='APPROVED' AND occurred_at>=$start AND occurred_at<$end",
    b,
    t,
  );
  const { cogs, waste } = await one(
    `SELECT COALESCE(SUM(IF(type='CONSUME',-qty_delta*unit_cost,0)),0) cogs,
COALESCE(SUM(IF(type='WASTE' AND qty_delta<0,-qty_delta*unit_cost,0)),0) waste
FROM inventory_transactions WHERE store_id=$store AND created_at>=$start AND created_at<$end`,
    b,
    t,
  );
  const grossProfit = new D(s.net).minus(cogs);
  return {
    ...s,
    cogs,
    waste,
    expense,
    grossProfit: grossProfit.toFixed(),
    operatingProfit: grossProfit.minus(waste).minus(expense).toFixed(),
  };
}
export function rows(t, b, kind) {
  if (byStore.includes(kind))
    check(
      !b.area && !b.method,
      422,
      "STORE_SCOPE",
      "Báo cáo này dùng toàn bộ cửa hàng. Bỏ lọc khu vực và phương thức.",
    );
  switch (kind) {
    case "profit":
      return profit(t, b).then((summary) => [
        { label: "Cửa hàng", ...summary },
      ]);
    case "payments":
      return query(
        `SELECT p.provider label,SUM(IF(p.type='CAPTURE',p.amount_vnd,0)) incoming,SUM(IF(p.type='REFUND',p.amount_vnd,0)) outgoing,
SUM(IF(p.status='VERIFIED',COALESCE(a.applied,0)*IF(p.type='CAPTURE',1,-1),0)) net,
SUM(IF(p.type='CAPTURE',p.amount_vnd-IF(p.status='VERIFIED',COALESCE(a.applied,0),0),0)) unapplied
FROM payment_transactions p LEFT JOIN (SELECT transaction_id,SUM(allocated_vnd) applied FROM payment_allocations WHERE store_id=$store GROUP BY transaction_id) a ON a.transaction_id=p.id
WHERE p.store_id=$store AND p.occurred_at>=$start AND p.occurred_at<$end ${b.method ? "AND p.provider=$method" : ""}
${b.area ? "AND EXISTS(SELECT 1 FROM payment_allocations x JOIN bills l ON l.id=x.bill_id JOIN orders o ON o.id=l.order_id JOIN table_sessions s ON s.id=o.table_session_id JOIN tables m ON m.id=s.table_id WHERE x.transaction_id=p.id AND m.area_id=$area)" : ""} GROUP BY p.provider ORDER BY label` +
          limit,
        b,
        t,
      );
    case "inventory":
      return query(
        `SELECT COALESCE(i.name,v.sku) label,s.base_unit unit,
SUM(IF(m.created_at<$start,m.qty_delta,0)) opening,
SUM(IF(m.created_at>=$start AND m.qty_delta>0,m.qty_delta,0)) received,
SUM(IF(m.created_at>=$start AND m.qty_delta<0,-m.qty_delta,0)) issued,
SUM(IF(m.created_at>=$start AND m.type='WASTE',COALESCE(r.qty,-m.qty_delta),0)) wasteQty,
SUM(m.qty_delta) closing
FROM inventory_transactions m JOIN stock_items s ON m.stock_item_id=s.id LEFT JOIN ingredients i ON s.ingredient_id=i.id LEFT JOIN product_variants v ON s.product_variant_id=v.id
LEFT JOIN inventory_reservations r ON m.type='WASTE' AND r.id=CAST(SUBSTRING_INDEX(m.event_key,':',-1) AS UNSIGNED)
WHERE m.store_id=$store AND m.created_at<$end GROUP BY s.id,i.name,v.sku,s.base_unit ORDER BY label,s.id` +
          limit,
        b,
        t,
      );
    case "suppliers":
      return query(
        `SELECT s.name label,COUNT(DISTINCT r.id) receipts,SUM(i.qty*i.unit_price) purchaseValue FROM purchase_receipts r JOIN purchase_orders p ON p.id=r.purchase_order_id JOIN suppliers s ON s.id=p.supplier_id JOIN purchase_receipt_items i ON i.receipt_id=r.id WHERE r.store_id=$store AND r.status='CONFIRMED' AND r.confirmed_at>=$start AND r.confirmed_at<$end GROUP BY s.id,s.name ORDER BY purchaseValue DESC,s.id` +
          limit,
        b,
        t,
      );
    case "products":
      return query(
        sales(b) +
          `SELECT i.product_snapshot_json->>'$.name' label,SUM(i.qty) units,SUM(i.unit_price_vnd*i.qty-i.discount_vnd) soldValue,SUM(i.cost_snapshot) cost FROM sales s JOIN orders o ON o.id=s.order_id JOIN order_items i ON i.order_id=s.order_id WHERE s.counted=1 AND o.status='COMPLETED' AND i.status='SERVED' GROUP BY i.product_id,i.product_snapshot_json->>'$.name' ORDER BY units DESC,i.product_id,label` +
          limit,
        b,
        t,
      );
    case "promotions":
      return query(
        sales(b) +
          `SELECT u.snapshot_json->>'$.code' label,COUNT(*) usesCount,SUM(u.discount_vnd) discount FROM sales s JOIN promotion_usages u ON u.order_id=s.order_id AND u.status='USED' WHERE s.counted=1 GROUP BY u.promotion_id,u.snapshot_json->>'$.code' ORDER BY discount DESC,u.promotion_id` +
          limit,
        b,
        t,
      );
    case "refunds":
      return query(
        sales(b) +
          "SELECT order_code label,localDay refundDay,provider,SUM(refunded) refunds FROM sales WHERE refunded>0 GROUP BY order_code,localDay,provider ORDER BY localDay DESC,label,provider" +
          limit,
        b,
        t,
      );
    default:
      return grouped(t, b, kind);
  }
}
export async function report(store, kind, input, exporting = false) {
  kinds.parse(kind);
  const bind = range(store, input);
  if (exporting) Object.assign(bind, { limit: 50001, offset: 0, page: 1 });
  return transaction(async (t) => {
    const data = await rows(t, bind, kind);
    const meta = metadata(bind);
    if (!byStore.includes(kind)) meta.totals = await totals(t, bind);
    return { data, meta };
  });
}
export function dashboard(store, input) {
  const b = range(store, input);
  return transaction(async (t) => {
    const summary = await totals(t, b);
    const methods = await grouped(t, b, "methods");
    const days = await grouped(t, { ...b, offset: 0, limit: 366 }, "revenue");
    const hours = await grouped(t, { ...b, offset: 0, limit: 24 }, "hourly");
    const top = await rows(t, { ...b, limit: 8, offset: 0 }, "products");
    const current = await one(
      `SELECT (SELECT COUNT(*) FROM table_sessions s JOIN tables m ON m.id=s.table_id WHERE s.store_id=$store AND s.active_table_key IS NOT NULL ${b.area ? "AND m.area_id=$area" : ""}) occupied,
(SELECT COUNT(*) FROM ingredients i JOIN stock_items x ON x.ingredient_id=i.id JOIN stock_balances y ON y.stock_item_id=x.id WHERE i.store_id=$store AND i.status='ACTIVE' AND y.on_hand-y.reserved<=i.min_stock) low,
(SELECT COUNT(*) FROM shifts WHERE store_id=$store AND status='CLOSED' AND variance<>0) variances`,
      b,
      t,
    );
    const recent = await query(
      "SELECT action,created_at createdAt FROM audit_logs WHERE store_id=$store ORDER BY id DESC LIMIT 8",
      b,
      t,
    );
    return {
      summary,
      methods,
      days,
      hours,
      top,
      current,
      recent,
      meta: metadata(b),
    };
  });
}
