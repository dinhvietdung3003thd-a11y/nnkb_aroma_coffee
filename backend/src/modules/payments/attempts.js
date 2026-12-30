import { active } from "../people/shift.js";
import { randomInt } from "node:crypto";
import { z } from "zod";
import { one, query, transaction } from "../auth/repository.js";
import { id } from "../auth/validator.js";
import { conflict, found, record } from "../catalog/service.js";
import { once } from "../catalog/bulk.js";
import { lastId, emit } from "../orders/events.js";
import { lockBill } from "./bills.js";
import { payable, fingerprint } from "./ledger.js";
import { configured, description } from "./payos.js";
const schema = z.strictObject({
  billVersion: z.number().int().positive(),
  method: z.literal("PAYOS"),
  allocationVnd: z.number().int().positive().optional(),
});
export async function attempt(ctx, key, t) {
  const row = await one(
    "SELECT id attemptId,bill_id billId,amount_vnd amountVnd,provider_order_code code,version,status,expires_at expiresAt,qr_ref qrPayload,checkout_url checkoutUrl FROM payment_attempts WHERE store_id=$store AND id=$key AND provider='PAYOS'",
    { store: ctx.store, key },
    t,
  );
  found(row);
  if (
    row.status !== "PENDING" ||
    new Date(row.expiresAt).getTime() <= Date.now()
  ) {
    row.qrPayload = null;
    row.checkoutUrl = null;
  }
  return {
    ...row,
    amountVnd: Number(row.amountVnd),
    description: description(row.code),
  };
}
export async function reserve(t, ctx, key, data, retry) {
  const { order, bill } = await lockBill(t, ctx, key);
  const due = await payable(t, order, bill, data.billVersion);
  const shift =
    ctx.jti &&
    !ctx.actor &&
    ctx.session === order.table_session_id &&
    order.public_token_hash
      ? null
      : (await active(t, ctx)).id;
  const amount = data.allocationVnd ?? due;
  conflict(amount <= due);
  const bind = {
    ...ctx,
    key,
    shift,
    hash: fingerprint(ctx, retry, "PAYOS"),
    version: bill.version,
    amount,
    code: randomInt(100000000, 1000000000000),
  };
  await query(
    "INSERT INTO payment_attempts(store_id,bill_id,provider,provider_order_code,amount_vnd,status,idempotency_key,bill_version,actor_id,shift_id,expires_at) VALUES($store,$key,'PAYOS',$code,$amount,'CREATING',$hash,$version,$actor,$shift,UTC_TIMESTAMP()+INTERVAL 10 MINUTE)",
    bind,
    t,
  );
  const id = await lastId(t);
  await record(ctx, t, "attempt", id, "create", null, { amount, bill: key });
  return { id };
}
export async function begin(provider, ctx, key, body, retry) {
  configured(provider);
  const data = schema.parse(body);
  const { id } = await once(ctx, "payos.create", retry, { key, data }, (t) =>
    reserve(t, ctx, key, data, retry),
  );
  return dispatch(provider, ctx, key, id);
}
export async function dispatch(provider, ctx, key, id) {
  const claim = await transaction(async (t) => {
    const row = await one(
      "SELECT * FROM payment_attempts WHERE id=$id FOR UPDATE",
      { id },
      t,
    );
    if (row.status !== "CREATING" || row.next_poll_at !== null) return;
    await query(
      "UPDATE payment_attempts SET next_poll_at=UTC_TIMESTAMP()+INTERVAL 15 SECOND WHERE id=$id",
      { id },
      t,
    );
    return row;
  });
  if (claim) {
    let result;
    try {
      result = await provider.createPayment({
        orderCode: Number(claim.provider_order_code),
        amount: Number(claim.amount_vnd),
        expiresAt: new Date(claim.expires_at),
      });
    } catch {
      // The provider may have processed the request. Poll this same code only.
      return attempt(ctx, id);
    }
    await transaction(async (t) => {
      const current = await one(
        "SELECT status FROM payment_attempts WHERE id=$id FOR UPDATE",
        { id },
        t,
      );
      if (current.status !== "CREATING") return;
      await query(
        "UPDATE payment_attempts SET provider_link_id=$linkId,status='PENDING',qr_ref=$qr,checkout_url=$url,version=version+1 WHERE id=$id",
        { ...result, id },
        t,
      );
      await emit(t, ctx, "payment.updated", key, claim.bill_version, {
        attemptId: id,
        status: "PENDING",
      });
    });
  }
  return attempt(ctx, id);
}
export function attemptRoutes(r, access, provider, sync) {
  r.post(
    "/bills/:id/payment-attempts",
    access("payment.create"),
    async (req, res) => {
      const result = await begin(
        provider,
        req.ctx,
        id.parse(req.params.id),
        req.body,
        req.get("Idempotency-Key"),
      );
      res.ok(result, result.status === "CREATING" ? 202 : 200);
    },
  );
  r.get("/payment-attempts/:id", access("payment.create"), async (req, res) =>
    res.ok(await attempt(req.ctx, id.parse(req.params.id))),
  );
  for (const op of ["cancel", "reconcile"])
    r.post(
      "/payment-attempts/:id/" + op,
      access(op === "cancel" ? "payment.create" : "payment.reconcile"),
      async (req, res) => {
        const key = id.parse(req.params.id);
        const current = await attempt(req.ctx, key);
        const code = Number(current.code);
        const api = configured(provider);
        const reason = z.string().trim().min(2).max(250).parse(req.body.reason);
        if (
          op === "cancel" &&
          ["CANCELLED", "EXPIRED"].includes(current.status)
        )
          return res.ok(current);
        if (op === "cancel")
          conflict(["PENDING", "PARTIAL"].includes(current.status));
        const data =
          op === "cancel"
            ? await api.cancelPayment(code, reason)
            : await api.getPaymentStatus(code);
        await sync(req.ctx, key, data);
        await transaction((t) =>
          record(req.ctx, t, "attempt", key, op, null, { reason }),
        );
        res.ok(await attempt(req.ctx, key));
      },
    );
}
