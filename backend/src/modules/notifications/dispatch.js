import { randomUUID, createHash } from "node:crypto";
import { one, query, transaction } from "../auth/repository.js";
export const rules = {
  "order.created": ["order.read", "Có đơn mới chờ duyệt"],
  "order.confirmed": ["kitchen.read", "Có món mới cần pha chế"],
  "item.ready": ["order.read", "Món đã sẵn sàng phục vụ"],
  "payment.paid": ["payment.create", "Đã xác minh thanh toán"],
  "payment.reconcile": ["payment.reconcile", "Có giao dịch cần đối soát", true],
  "stock.low": ["stock.read", "Tồn kho dưới ngưỡng"],
  "stock.expiring": ["stock.read", "Có lô hàng sắp hết hạn"],
  "stock.drift": ["stock.adjust", "Số dư kho và sổ kho chưa khớp", true],
  "shift.overdue": ["shift.reconcile", "Có ca đã mở quá 12 giờ"],
  "shift.variance": ["shift.reconcile", "Có ca lệch quỹ chưa duyệt"],
  "backup.failed": [
    "settings.manage",
    "Chưa có xác nhận sao lưu trong 24 giờ",
    true,
  ],
  "search.failed": ["settings.manage", "Cần kiểm tra đồng bộ tìm kiếm", true],
  "forecast.ready": ["ai.forecast", "Đã có dự báo nhu cầu"],
  "report.daily": ["report.read", "Báo cáo cuối ngày đã sẵn sàng"],
};
export function route(type, data) {
  if (type === "order.updated" && data.status === "CONFIRMED")
    return "order.confirmed";
  if (type === "item.status" && data.status === "READY") return "item.ready";
  if (type === "payment.updated")
    return {
      PAID: "payment.paid",
      RECONCILIATION_REQUIRED: "payment.reconcile",
    }[data.status];
  if (type === "inventory.low")
    return {
      LOW: "stock.low",
      EXPIRING: "stock.expiring",
      DRIFT: "stock.drift",
    }[data.reason];
  if (Object.hasOwn(rules, type)) return type;
}
export async function enqueue(t, store, type, key, unique) {
  if (!type) return;
  const event = unique
    ? createHash("sha256")
        .update([store, type, key, unique].join(":"))
        .digest("hex")
        .slice(0, 36)
    : randomUUID();
  await query(
    "INSERT INTO outbox_events(store_id,event_id,aggregate_type,aggregate_id,version,event_type,payload_json) VALUES($store,$event,'notification',$key,1,'notice.dispatch',$data) ON DUPLICATE KEY UPDATE id=id",
    { store, event, key, data: JSON.stringify({ type }) },
    t,
  );
  return event;
}
export async function deliver(t, row) {
  const { type } = row.payload_json;
  const [permission, message, critical] = rules[type];
  const bind = {
    store: row.store_id,
    permission,
    type,
    event: row.event_id,
    payload: JSON.stringify({ message, reference: row.aggregate_id }),
    mail: critical && process.env.SMTP_URL ? "PENDING" : "NONE",
  };
  await query(
    `INSERT INTO notifications(store_id,recipient_user_id,event_id,type,permission_code,payload_json,email_status,next_retry_at)
SELECT DISTINCT u.store_id,u.id,$event,$type,$permission,$payload,$mail,UTC_TIMESTAMP()
FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN role_permissions rp ON rp.role_id=ur.role_id JOIN permissions p ON p.id=rp.permission_id
WHERE u.store_id=$store AND u.status='ACTIVE' AND p.code=$permission
AND EXISTS(SELECT 1 FROM user_roles nr JOIN role_permissions np ON np.role_id=nr.role_id JOIN permissions n ON n.id=np.permission_id WHERE nr.user_id=u.id AND n.code='notification.read')
ON DUPLICATE KEY UPDATE notifications.id=notifications.id`,
    bind,
    t,
  );
  await query("UPDATE outbox_events SET status='SENT' WHERE id=$id", row, t);
  return query(
    "SELECT recipient_user_id recipient FROM notifications WHERE event_id=$event AND store_id=$store",
    bind,
    t,
  );
}
export async function pump() {
  let id;
  try {
    return await transaction(async (t) => {
      const row = await one(
        "SELECT * FROM outbox_events WHERE event_type='notice.dispatch' AND status='PENDING' AND next_retry_at<=UTC_TIMESTAMP(6) ORDER BY id LIMIT 1 FOR UPDATE SKIP LOCKED",
        {},
        t,
      );
      if (!row) return [];
      id = row.id;
      return deliver(t, row);
    });
  } catch (e) {
    if (id)
      await query(
        "UPDATE outbox_events SET status=IF(attempts>=7,'DLQ','PENDING'),next_retry_at=TIMESTAMPADD(SECOND,POW(2,attempts),UTC_TIMESTAMP()),attempts=attempts+1 WHERE id=$id AND status='PENDING'",
        { id },
      );
    throw e;
  }
}
