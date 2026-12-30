import { createHash, createHmac } from "node:crypto";
import { z } from "zod";
import { transaction, one, query } from "../auth/repository.js";
import { once } from "../catalog/bulk.js";
import { conflict, found } from "../catalog/service.js";
import { items } from "../orders/quote.js";
import { create, details } from "../orders/service.js";
import { split, changeBill } from "../payments/bills.js";
import { configured, payos } from "../payments/payos.js";
import { reserve, dispatch, attempt } from "../payments/attempts.js";
import { guest } from "./session.js";

const tokenSchema = z.string().regex(/^[a-f0-9]{64}$/);
const hash = (ctx, token) =>
  createHash("sha256")
    .update(ctx.jti + ":" + token)
    .digest("hex");
const amount = z.number().int().positive();
const submission = z.strictObject({ items, expectedTotal: amount });
const checkout = z.strictObject({ version: amount, expectedTotal: amount });
export async function owned(t, c, token) {
  const order = await one(
    "SELECT id,version,total_vnd total,status,payment_status paymentStatus FROM orders WHERE public_token_hash=$hash AND store_id=$store AND table_session_id=$session FOR UPDATE",
    { ...c, hash: hash(c, token) },
    t,
  );
  found(order);
  return order;
}
async function track(t, c, token) {
  const row = await owned(t, c, token);
  const o = await details(c, row.id, t);
  const receipts = await query(
    "SELECT i.invoice_no code,i.issued_at issuedAt,i.total_vnd total,i.snapshot_json snapshot FROM invoices i JOIN bills b ON b.id=i.bill_id WHERE b.order_id=$id AND i.store_id=$store ORDER BY i.id",
    { id: row.id, store: c.store },
    t,
  );
  return {
    code: o.code,
    receipts: receipts.map((r) => ({
      code: r.code,
      issuedAt: r.issuedAt,
      total: Number(r.total),
      shop: r.snapshot.shop.name,
      lines: r.snapshot.items.map((i) => ({
        name: i.snapshot.name,
        qty: i.qty,
        amount: Number(i.amount),
      })),
    })),
    status: o.status,
    paymentStatus: o.paymentStatus,
    total: o.total,
    discount: o.discount,
    version: o.version,
    canPay:
      o.paymentStatus === "UNPAID" &&
      !["CANCELLED", "COMPLETED", "PENDING"].includes(o.status) &&
      (o.status === "SERVED" || o.prepay === true || o.prepay === 1),
    items: o.items.map(({ status, snapshot: s }) => ({
      status,
      name: s.name,
      label: s.label,
      qty: s.qty,
      unitPrice: s.unitPrice,
      toppings: s.toppings.map(({ name, qty }) => ({ name, qty })),
    })),
  };
}
const payment = ({
  status,
  expiresAt,
  qrPayload,
  checkoutUrl,
  amountVnd,
  description,
}) => ({ status, expiresAt, qrPayload, checkoutUrl, amountVnd, description });
export function guestOrders(r, cfg, provider = payos(process.env)) {
  const context = (req, t) =>
    guest(t, cfg, req.store, req.get("authorization"));
  const scope = async (req) => ({
    ...(await transaction((t) => context(req, t))),
    requestId: req.res.locals.meta.requestId,
  });
  r.post("/orders", async (req, res) => {
    const data = submission.parse(req.body);
    const c = await scope(req);
    const retry = z
      .string()
      .trim()
      .min(8)
      .max(128)
      .parse(req.get("Idempotency-Key"));
    const token = createHmac("sha256", cfg.JWT_REFRESH_SECRET)
      .update("guest-order:" + c.jti + ":" + retry)
      .digest("hex");
    await once(c, "guest.submit", retry, data, async (t) => {
      await context(req, t);
      const order = await create(t, c, {
        ...data,
        type: "DINE_IN",
        tableSessionId: c.session,
      });
      await query(
        "UPDATE orders SET public_token_hash=$hash,customer_id=$customer WHERE id=$id",
        { hash: hash(c, token), id: order.id, customer: c.customer },
        t,
      );
      return { id: order.id };
    });
    res.ok({
      token,
      order: await transaction(async (t) =>
        track(t, await context(req, t), token),
      ),
    });
  });
  r.get("/orders/:token", async (req, res) => {
    const token = tokenSchema.parse(req.params.token);
    res.ok(
      await transaction(async (t) => track(t, await context(req, t), token)),
    );
  });
  r.post("/orders/:token/checkout", async (req, res) => {
    const token = tokenSchema.parse(req.params.token),
      data = checkout.parse(req.body);
    const c = await scope(req),
      retry = req.get("Idempotency-Key");
    const { id, key } = await once(
      c,
      "guest.checkout",
      retry,
      { hash: hash(c, token), data },
      async (t) => {
        await context(req, t);
        const o = await owned(t, c, token);
        conflict(
          o.version === data.version &&
            Number(o.total) === data.expectedTotal &&
            o.paymentStatus === "UNPAID" &&
            !["PENDING", "COMPLETED", "CANCELLED"].includes(o.status),
        );
        configured(provider);
        const bills = await query(
          "SELECT id,status,version,total_vnd total FROM bills WHERE order_id=$id AND status<>'VOID' FOR UPDATE",
          { id: o.id },
          t,
        );
        let bill = bills[0];
        if (!bill) {
          [bill] = await split(t, c, o.id, {
            version: o.version,
            amounts: [data.expectedTotal],
          });
          await changeBill(t, c, bill.id, "lock", { version: 1 });
          bill.version = 2;
        } else
          conflict(
            bills.length === 1 &&
              bill.status === "LOCKED" &&
              Number(bill.total) === data.expectedTotal,
          );
        const reserved = await reserve(
          t,
          c,
          bill.id,
          { billVersion: bill.version },
          retry,
        );
        return { ...reserved, key: bill.id };
      },
    );
    res.ok(payment(await dispatch(provider, c, key, id)));
  });
  r.get("/orders/:token/payment", async (req, res) => {
    const token = tokenSchema.parse(req.params.token);
    const state = await transaction(async (t) => {
      const c = await context(req, t);
      const o = await owned(t, c, token);
      const row = await one(
        "SELECT a.id FROM payment_attempts a JOIN bills b ON b.id=a.bill_id WHERE b.order_id=$id AND b.status<>'VOID' AND a.provider='PAYOS' AND a.actor_id IS NULL ORDER BY a.id DESC LIMIT 1",
        { id: o.id },
        t,
      );
      return {
        paymentStatus: o.paymentStatus,
        attempt: row ? payment(await attempt(c, row.id, t)) : null,
      };
    });
    res.ok(state);
  });
}
