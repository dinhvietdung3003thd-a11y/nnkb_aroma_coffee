import { randomUUID } from "node:crypto";
import { z } from "zod";
import { rateLimit } from "express-rate-limit";
import nodemailer from "nodemailer";
import { Router } from "express";
import { staffAccess } from "../catalog/routes.js";
import { once } from "../catalog/bulk.js";
import { record, conflict, found } from "../catalog/service.js";
import { id, requireValue as check, ApiError } from "../auth/validator.js";
import { authService } from "../auth/service.js";
import { one, query, transaction } from "../auth/repository.js";
import { normalize } from "../people/routes.js";
import { lastId } from "../orders/events.js";
const name = z.string().trim().min(1).max(100);
const phone = z.string().trim().min(8).max(24).transform(normalize);
const booking = z.strictObject({
  guestName: name,
  phone,
  startAt: z.iso.datetime(),
  endAt: z.iso.datetime(),
  partySize: z.number().int().min(1).max(999),
  tableId: id.optional(),
});
const contact = z.strictObject({
  name,
  emailOrPhone: z.union([z.email().max(254), phone]),
  body: z.string().trim().min(5).max(4000),
});
const version = z.number().int().positive();
export async function book(t, c, d) {
  const start = new Date(d.startAt),
    end = new Date(d.endAt);
  check(
    start > Date.now() && start < end && end - start <= 86400000,
    422,
    "INVALID_INTERVAL",
    "Chọn thời gian trong tương lai, tối đa 24 giờ",
  );
  const bind = { ...d, ...c, start, end, customer: c.customer ?? null };
  const options = await query(
    "SELECT b.id FROM tables b JOIN areas a ON a.id=b.area_id WHERE b.store_id=$store AND a.status='ACTIVE' AND b.status='FREE' AND b.capacity>=$partySize" +
      (d.tableId ? " AND b.id=$tableId" : "") +
      " ORDER BY b.capacity,b.id",
    bind,
    t,
  );
  for (const { id: table } of options) {
    const scope = { ...bind, table };
    const row = await one(
      "SELECT b.id FROM tables b JOIN areas a ON a.id=b.area_id WHERE b.id=$table AND b.store_id=$store AND b.capacity>=$partySize AND b.status='FREE' AND a.status='ACTIVE' FOR UPDATE",
      scope,
      t,
    );
    if (
      !row ||
      (await one(
        "SELECT id FROM reservations WHERE table_id=$table AND status IN ('PENDING','CONFIRMED','ARRIVED') AND start_at<$end AND end_at>$start LIMIT 1 FOR UPDATE",
        scope,
        t,
      ))
    )
      continue;
    await query(
      "INSERT INTO reservations(store_id,table_id,customer_id,guest_name,phone,start_at,end_at,party_size) VALUES($store,$table,$customer,$guestName,$phone,$start,$end,$partySize)",
      scope,
      t,
    );
    const key = await lastId(t);
    await record(c, t, "reservation", key, "request", null, {
      table,
      start,
      end,
    });
    return { id: key, status: "PENDING" };
  }
  throw new ApiError(
    409,
    "NO_TABLE",
    "Không còn bàn phù hợp trong khoảng giờ này",
  );
}
export function publicForms(
  r,
  cfg,
  mail = cfg.SMTP_URL && nodemailer.createTransport(cfg.SMTP_URL),
) {
  const auth = authService(cfg);
  const limit = rateLimit({
    windowMs: 600000,
    limit: 8,
    handler: () => {
      throw new ApiError(429, "RATE_LIMIT", "Vui lòng thử lại sau");
    },
  });
  r.post("/reservations", limit, async (req, res) => {
    const d = booking.parse(req.body);
    const c = {
      store: req.store,
      actor: null,
      requestId: res.locals.meta.requestId,
    };
    if (req.get("authorization")) {
      const user = await auth.authenticate(
        c,
        req.get("authorization").replace(/^Bearer /, ""),
      );
      const customer = await one(
        "SELECT id FROM customers WHERE store_id=$store AND user_id=$actor",
        user,
      );
      found(customer);
      c.actor = user.actor;
      c.customer = customer.id;
    }
    res.ok(await transaction((t) => book(t, c, d)));
  });
  r.post("/contact", limit, async (req, res) => {
    const d = contact.parse(req.body);
    await query(
      "INSERT INTO contact_messages(store_id,name,email_or_phone,body) VALUES($store,$name,$emailOrPhone,$body)",
      { store: req.store, ...d },
    );
    if (mail && process.env.CONTACT_NOTIFY_TO)
      await mail
        .sendMail({
          to: process.env.CONTACT_NOTIFY_TO,
          from: process.env.SMTP_FROM,
          subject: "Aroma Coffee · Có liên hệ mới",
          text: "Mở mục Liên hệ trong trang quản trị để xử lý.",
        })
        .catch(() => console.error("contact.notification.failed"));
    res.ok({ status: "NEW" });
  });
}
const states = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["ARRIVED", "CANCELLED"],
};
export async function expireBookings() {
  return transaction(async (t) => {
    const rows = await query(
      "SELECT id,store_id store,status FROM reservations WHERE (status='PENDING' AND start_at<=UTC_TIMESTAMP()) OR (status='CONFIRMED' AND LEAST(end_at,start_at+INTERVAL 15 MINUTE)<=UTC_TIMESTAMP()) ORDER BY id LIMIT 100 FOR UPDATE SKIP LOCKED",
      {},
      t,
    );
    for (const row of rows) {
      const status = row.status === "PENDING" ? "EXPIRED" : "NO_SHOW";
      await query(
        "UPDATE reservations SET status=$status,version=version+1 WHERE id=$id",
        { id: row.id, status },
        t,
      );
      await record(
        { store: row.store, actor: null, requestId: randomUUID() },
        t,
        "reservation",
        row.id,
        "expire",
        { status: row.status },
        { status },
      );
    }
    return rows.length;
  });
}
export function bookingWorker() {
  let stopped = false,
    timer;
  async function run() {
    try {
      await expireBookings();
    } catch {
      console.error("booking.expiry.failed");
    }
    if (!stopped) timer = setTimeout(run, 60000);
  }
  run();
  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}
export function bookingRoutes(cfg) {
  const r = Router(),
    access = staffAccess(cfg),
    manage = access("reservation.manage");
  const select =
    "SELECT r.id,r.version,b.code tableCode,r.start_at startAt,r.end_at endAt,r.party_size partySize,r.status";
  const from =
    " FROM reservations r JOIN tables b ON b.id=r.table_id WHERE r.store_id=$store";
  r.get("/me/reservations", access("order.own"), async (req, res) =>
    res.ok(
      await query(
        select +
          from +
          " AND r.customer_id=(SELECT id FROM customers WHERE store_id=$store AND user_id=$actor) ORDER BY r.start_at DESC LIMIT 100",
        req.ctx,
      ),
    ),
  );
  r.get("/reservations", manage, async (req, res) =>
    res.ok(
      await query(
        select +
          ",r.guest_name guestName,CONCAT('••••',RIGHT(r.phone,4)) phone" +
          from +
          " ORDER BY r.created_at DESC LIMIT 100",
        req.ctx,
      ),
    ),
  );
  r.get("/reservations/:id", manage, async (req, res) => {
    const row = await one(
      select + ",r.guest_name guestName,r.phone" + from + " AND r.id=$key",
      { ...req.ctx, key: id.parse(req.params.id) },
    );
    found(row);
    res.ok(row);
  });
  for (const cancel of [true, false])
    r[cancel ? "post" : "patch"](
      "/reservations/:id" + (cancel ? "/cancel" : ""),
      manage,
      async (req, res) => {
        const key = id.parse(req.params.id);
        const d = cancel
          ? {
              ...z.strictObject({ version, reason: name }).parse(req.body),
              status: "CANCELLED",
            }
          : z
              .strictObject({
                version,
                status: z.enum(["CONFIRMED", "ARRIVED"]),
              })
              .parse(req.body);
        res.ok(
          await once(
            req.ctx,
            "reservation.update",
            req.get("Idempotency-Key"),
            { key, d },
            async (t) => {
              const bind = { ...req.ctx, key, ...d };
              const row = await one(
                "SELECT version,status,end_at>UTC_TIMESTAMP() currentBooking FROM reservations WHERE store_id=$store AND id=$key FOR UPDATE",
                bind,
                t,
              );
              found(row);
              conflict(
                row.version === d.version &&
                  states[row.status]?.includes(d.status) &&
                  (cancel || Number(row.currentBooking)),
              );
              await query(
                "UPDATE reservations SET status=$status,version=version+1 WHERE id=$key",
                bind,
                t,
              );
              await record(
                req.ctx,
                t,
                "reservation",
                key,
                "update",
                { status: row.status },
                d,
              );
              return { id: key, status: d.status };
            },
          ),
        );
      },
    );
  r.get("/contacts", manage, async (req, res) =>
    res.ok(
      await query(
        "SELECT id,version,name,email_or_phone emailOrPhone,body,status,assigned_to assignedTo,created_at createdAt FROM contact_messages WHERE store_id=$store ORDER BY id DESC LIMIT 100",
        req.ctx,
      ),
    ),
  );
  r.patch("/contacts/:id", manage, async (req, res) => {
    const key = id.parse(req.params.id),
      d = z
        .strictObject({
          version,
          status: z.enum(["IN_PROGRESS", "RESOLVED", "SPAM"]),
        })
        .parse(req.body);
    res.ok(
      await transaction(async (t) => {
        const bind = { ...req.ctx, key, ...d };
        const row = await one(
          "SELECT version,status FROM contact_messages WHERE id=$key AND store_id=$store FOR UPDATE",
          bind,
          t,
        );
        found(row);
        conflict(row.version === d.version);
        await query(
          "UPDATE contact_messages SET assigned_to=$actor,status=$status,version=version+1 WHERE id=$key",
          bind,
          t,
        );
        await record(req.ctx, t, "contact", key, "process", row, d);
        return { id: key };
      }),
    );
  });
  return r;
}
