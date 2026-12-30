import { z } from "zod";
import { id } from "../auth/validator.js";
import { query, one } from "../auth/repository.js";
export const filters = z
  .strictObject({
    from: z.iso.date(),
    to: z.iso.date(),
    area: id.optional(),
    method: z.enum(["CASH", "MANUAL", "PAYOS"]).optional(),
    page: z.coerce.number().int().min(1).max(100000).default(1),
    limit: z.coerce.number().int().min(1).max(100).default(30),
  })
  .refine(
    (d) =>
      d.from < d.to && Date.parse(d.to) - Date.parse(d.from) <= 366 * 86400000,
  );
export function range(store, input) {
  const f = filters.parse(input);
  const instant = (d) => new Date(d + "T00:00:00+07:00");
  return {
    store,
    ...f,
    start: instant(f.from),
    end: instant(f.to),
    offset: (f.page - 1) * f.limit,
  };
}
export function metadata(bind) {
  const { from, to, area, method, page, limit } = bind;
  return {
    from,
    to,
    area,
    method,
    page,
    limit,
    timezone: "Asia/Ho_Chi_Minh",
    generatedAt: new Date().toISOString(),
    policy: "cash-v1",
  };
}
// The window includes prior tenders on the same order, even outside the requested period.
// Differences of cumulative floors allocate whole dong exactly once across split bills.
export function sales(b) {
  return `WITH relevant AS (
 SELECT DISTINCT b.order_id FROM payment_transactions p
 JOIN payment_allocations a ON a.transaction_id=p.id JOIN bills b ON b.id=a.bill_id
 WHERE p.store_id=$store AND p.status='VERIFIED' AND p.occurred_at>=$start AND p.occurred_at<$end
 ${b.method ? "AND p.provider=$method" : ""}
), tenders AS (
 SELECT a.id,p.occurred_at,p.type,p.provider,p.shift_id,p.actor_id,o.created_by,o.customer_id,o.id order_id,o.code order_code,b.id bill_id,
 o.total_vnd due,o.discount_vnd discountTotal,IF(p.type='CAPTURE',a.allocated_vnd,0) paid,IF(p.type='REFUND',a.allocated_vnd,0) refunded,
 SUM(IF(p.type='CAPTURE',a.allocated_vnd,0)) OVER(PARTITION BY o.id ORDER BY p.occurred_at,p.id,a.id ROWS UNBOUNDED PRECEDING) running
 FROM relevant r JOIN orders o ON o.id=r.order_id JOIN bills b ON b.order_id=o.id
 JOIN payment_allocations a ON a.bill_id=b.id JOIN payment_transactions p ON p.id=a.transaction_id
 LEFT JOIN table_sessions s ON s.id=o.table_session_id LEFT JOIN tables t ON t.id=s.table_id
 WHERE p.store_id=$store AND p.status='VERIFIED' AND b.status<>'VOID' AND o.total_vnd>0 ${b.area ? "AND t.area_id=$area" : ""}
), sales AS (
 SELECT *,DATE(occurred_at+INTERVAL 7 HOUR) localDay,HOUR(occurred_at+INTERVAL 7 HOUR) localHour,
 (running*discountTotal DIV due)-((running-paid)*discountTotal DIV due) discount,
 IF(paid>0 AND running=due,1,0) counted,paid-refunded net
 FROM tenders WHERE occurred_at>=$start AND occurred_at<$end ${b.method ? "AND provider=$method" : ""}
) `;
}
export const sums = `COALESCE(SUM(paid+discount),0) gross,COALESCE(SUM(discount),0) discount,COALESCE(SUM(refunded),0) refunds,COALESCE(SUM(net),0) net,COALESCE(SUM(counted),0) ordersCount,COALESCE(ROUND(SUM(net)/NULLIF(SUM(counted),0)),0) aov`;
export const totals = (t, b) =>
  one(sales(b) + "SELECT " + sums + " FROM sales", b, t);
const groups = {
  revenue: "localDay",
  hourly: "localHour",
  customers: "COALESCE(c.code,'Khách lẻ')",
  employees: "COALESCE(u.display_name,'Tự phục vụ')",
  shifts: "COALESCE(shift_id,'Online')",
  orders: "order_code",
  methods: "provider",
};
export function grouped(t, b, kind) {
  const key = groups[kind];
  const join =
    kind === "customers"
      ? " LEFT JOIN customers c ON c.id=sales.customer_id"
      : kind === "employees"
        ? " LEFT JOIN users u ON u.id=sales.created_by"
        : "";
  const group = kind === "employees" ? "sales.created_by,u.display_name" : key;
  return query(
    sales(b) +
      "SELECT " +
      key +
      " label," +
      (kind === "orders" ? "MIN(order_id) orderId," : "") +
      sums +
      " FROM sales" +
      join +
      " GROUP BY " +
      group +
      " ORDER BY " +
      (kind === "revenue" || kind === "hourly" ? "label" : "net DESC,label") +
      " LIMIT $limit OFFSET $offset",
    b,
    t,
  );
}
