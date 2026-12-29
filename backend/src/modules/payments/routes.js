import { invoices } from "./invoices.js";
import { resolve, resolution } from "./resolve.js";
import { refunds } from "./refunds.js";
import { one } from "../auth/repository.js";
import { attemptRoutes } from "./attempts.js";
import { webhook, sync } from "./evidence.js";
import { payos } from "./payos.js";
import { counterRoutes } from "./counter.js";
import { Router } from "express";
import { z } from "zod";
import { staffAccess } from "../catalog/routes.js";
import { once } from "../catalog/bulk.js";
import { id } from "../auth/validator.js";
import { revision, splitInput, list, split, changeBill } from "./bills.js";
export function paymentRoutes(cfg) {
  const r = Router(),
    access = staffAccess(cfg);
  function post(path, schema, work, permission = "payment.create") {
    r.post(path, access(permission), async (req, res) => {
      const key = id.parse(req.params.id),
        data = schema.parse(req.body);
      const retry = req.get("Idempotency-Key");
      res.ok(
        await once(req.ctx, path, retry, { key, data }, (t) =>
          work(t, req.ctx, key, data, retry),
        ),
      );
    });
  }
  r.get("/orders/:id/bills", access("payment.create"), async (req, res) =>
    res.ok(await list(req.ctx, id.parse(req.params.id))),
  );
  post("/orders/:id/bills/split", splitInput, split);
  post("/bills/:id/lock", revision, (t, c, k, d) =>
    changeBill(t, c, k, "lock", d),
  );
  post(
    "/bills/:id/void",
    revision.extend({ reason: z.string().trim().min(2).max(250) }),
    (t, c, k, d) => changeBill(t, c, k, "void", d),
  );
  post(
    "/reconciliation-cases/:id/resolve",
    resolution,
    resolve,
    "payment.reconcile",
  );
  invoices(r, access);
  refunds(r, access, post);
  counterRoutes(r, access, post);
  const provider = payos(process.env);
  attemptRoutes(r, access, provider, sync);
  r.post("/webhooks/payos", async (req, res) => {
    const store = await one(
      "SELECT id FROM stores WHERE code=$code AND status='ACTIVE'",
      { code: cfg.STORE_CODE },
    );
    await webhook(
      provider,
      { store: store.id, requestId: res.locals.meta.requestId },
      req.body,
      process.env.PAYOS_WEBHOOK_STORAGE_KEY,
    );
    res.status(200).json({ success: true });
  });
  return r;
}
