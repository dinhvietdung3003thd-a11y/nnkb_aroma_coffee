import nodemailer from "nodemailer";
import { one, query, transaction, permissions } from "../auth/repository.js";
export async function sendNext(mail, from, only = null) {
  const row = await transaction(async (t) => {
    const n = await one(
      "SELECT n.id,n.recipient_user_id actor,n.permission_code permission,u.email,u.status FROM notifications n JOIN users u ON n.recipient_user_id=u.id WHERE ($only IS NULL OR n.id=$only) AND n.email_status IN ('PENDING','SENDING') AND n.next_retry_at<=UTC_TIMESTAMP() ORDER BY n.id LIMIT 1 FOR UPDATE SKIP LOCKED",
      { only },
      t,
    );
    if (!n) return;
    const grants = await permissions(n.actor, t);
    if (
      n.status !== "ACTIVE" ||
      !grants.includes("notification.read") ||
      !grants.includes(n.permission)
    ) {
      await query(
        "UPDATE notifications SET email_status='NONE' WHERE id=$id",
        n,
        t,
      );
      return;
    }
    await query(
      "UPDATE notifications SET email_status='SENDING',next_retry_at=UTC_TIMESTAMP()+INTERVAL 5 MINUTE,attempts=attempts+1 WHERE id=$id",
      n,
      t,
    );
    return n;
  });
  if (!row) return;
  try {
    await mail.sendMail({
      from,
      to: row.email,
      subject: "Aroma Coffee · Cần kiểm tra",
      text: "Có cảnh báo quan trọng trong hộp thư Aroma Coffee. Đăng nhập để kiểm tra.",
    });
    await query(
      "UPDATE notifications SET email_status='SENT' WHERE id=$id",
      row,
    );
  } catch {
    await query(
      "UPDATE notifications SET email_status=IF(attempts>=5,'FAILED','PENDING'),next_retry_at=TIMESTAMPADD(MINUTE,POW(2,attempts),UTC_TIMESTAMP()) WHERE id=$id",
      row,
    );
  }
}
export function startMail(env) {
  if (!env.SMTP_URL || !env.SMTP_FROM) return () => {};
  const mail = nodemailer.createTransport(env.SMTP_URL);
  let busy = false;
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await sendNext(mail, env.SMTP_FROM);
    } catch {
      console.error("notification.email.failed");
    } finally {
      busy = false;
    }
  }, 5000);
  return () => clearInterval(timer);
}
