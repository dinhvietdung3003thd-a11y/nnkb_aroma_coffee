import { staffPin } from "../public/session.js";
import { Router } from "express";
import { randomUUID } from "node:crypto";
import { z } from "zod";
import { staffAccess } from "../catalog/routes.js";
import { once } from "../catalog/bulk.js";
import { found, conflict, record } from "../catalog/service.js";
import { id } from "../auth/validator.js";
import { one, query } from "../auth/repository.js";
import { floor, open, change } from "./floor.js";
import { lastId, emit } from "./events.js";
import { quote, items, orderInput } from "./quote.js";
import { action, create, details, editPending, transition } from "./service.js";
const version = z.number().int().positive();
const rev = z.strictObject({ version });
const cancel = rev.extend({ reason: z.string().trim().min(2).max(250) });
const area = z.strictObject({
  name: z.string().trim().min(1).max(100),
  floor: z.string().trim().min(1).max(50),
  sortOrder: z.number().int().min(0).max(9999).default(0),
});
const table = z.strictObject({
  code: z.string().trim().min(1).max(32),
  areaId: id,
  capacity: z.number().int().min(1).max(999),
  status: z.enum(["FREE", "MAINTENANCE"]).default("FREE"),
});
async function manage(t, ctx, key, d, kind, remove = false) {
  const bind = { ...d, store: ctx.store, key, qr: randomUUID() };
  const isArea = kind === "areas";
  let before = null;
  if (!isArea)
    found(
      await one(
        "SELECT id FROM areas WHERE store_id=$store AND id=$areaId AND status='ACTIVE' FOR UPDATE",
        bind,
        t,
      ),
    );
  if (key) {
    before = await one(
      "SELECT * FROM " + kind + " WHERE id=$key AND store_id=$store FOR UPDATE",
      bind,
      t,
    );
    found(before);
    conflict(before.version === d.version);
    if (remove)
      conflict(
        !(await one(
          "SELECT id FROM tables WHERE area_id=$key LIMIT 1 FOR UPDATE",
          bind,
          t,
        )),
      );
    if (!isArea)
      conflict(
        !(await one(
          "SELECT id FROM table_sessions WHERE active_table_key=$key FOR UPDATE",
          bind,
          t,
        )),
      );
  }
  const fields = isArea
    ? "name=$name,floor=$floor,sort_order=$sortOrder"
    : "code=$code,area_id=$areaId,capacity=$capacity,status=$status";
  if (key)
    await query(
      "UPDATE " +
        kind +
        " SET version=version+1," +
        (remove ? "status='INACTIVE'" : fields) +
        " WHERE id=$key",
      bind,
      t,
    );
  else {
    await query(
      "INSERT INTO " +
        kind +
        " SET store_id=$store," +
        fields +
        (isArea ? "" : ",qr_public_code=$qr"),
      bind,
      t,
    );
    key = await lastId(t);
  }
  await record(
    ctx,
    t,
    kind,
    key,
    remove ? "delete" : before ? "update" : "create",
    before,
    d,
  );
  await emit(t, ctx, "table.updated", key, (before?.version ?? 0) + 1, {
    kind,
  });
  return { id: key };
}
const joins =
  " FROM orders o LEFT JOIN table_sessions s ON s.id=o.table_session_id LEFT JOIN tables b ON b.id=s.table_id ";
const filters = z.strictObject({
  table: id.optional(),
  employee: id.optional(),
  status: z
    .enum([
      "PENDING",
      "CONFIRMED",
      "PREPARING",
      "READY",
      "SERVED",
      "COMPLETED",
      "CANCELLED",
    ])
    .optional(),
  date: z.iso.date().optional(),
  before: id.optional(),
  code: z.string().max(48).optional(),
});
async function list(store, input) {
  const f = filters.parse(input);
  const clauses = {
    table: "b.id=$table",
    employee: "o.created_by=$employee",
    status: "o.status=$status",
    date: "o.created_at>=DATE_SUB($date,INTERVAL 7 HOUR) AND o.created_at<DATE_ADD($date,INTERVAL 17 HOUR)",
    before: "o.id<$before",
    code: "o.code LIKE CONCAT($code,'%')",
  };
  return query(
    "SELECT o.id,o.code,o.status,o.type,o.payment_status paymentStatus,o.total_vnd total,o.created_at createdAt,b.code tableCode,u.display_name employee,u.id employeeId" +
      joins +
      "LEFT JOIN users u ON u.id=o.created_by WHERE o.store_id=$store " +
      Object.keys(f)
        .map((k) => " AND " + clauses[k])
        .join("") +
      " ORDER BY o.id DESC LIMIT 50",
    { store, ...f },
  );
}
export function orderRoutes(cfg) {
  const r = Router(),
    access = staffAccess(cfg);
  staffPin(r, cfg);
  function write(method, path, permission, schema, work) {
    r[method](path, access(permission), async (req, res) => {
      const data = schema.parse(req.body);
      const params = z.record(z.string(), id).parse(req.params);
      res.ok(
        await once(
          req.ctx,
          method + " " + path,
          req.get("Idempotency-Key"),
          { params, data },
          (t) => work(t, req.ctx, params.id, data, params.itemId),
        ),
      );
    });
  }
  r.get("/areas", access("table.read"), async (req, res) =>
    res.ok(
      await query(
        "SELECT id,name,floor,sort_order sortOrder,version FROM areas WHERE store_id=$store AND status='ACTIVE' ORDER BY sort_order,id",
        req.ctx,
      ),
    ),
  );
  r.get("/tables", access("table.read"), async (req, res) =>
    res.ok(await floor(req.ctx.store)),
  );
  for (const [kind, schema] of Object.entries({ areas: area, tables: table })) {
    const save = (t, c, k, d) => manage(t, c, k, d, kind);
    write("post", "/" + kind, "table.manage", schema, save);
    write(
      "patch",
      "/" + kind + "/:id",
      "table.manage",
      schema.extend({ version }),
      save,
    );
  }
  write("delete", "/areas/:id", "table.manage", rev, (t, c, k, d) =>
    manage(t, c, k, d, "areas", true),
  );
  write(
    "post",
    "/tables/:id/sessions",
    "order.create",
    z.strictObject({}),
    open,
  );
  write(
    "post",
    "/table-sessions/:id/close",
    "order.update",
    rev,
    (t, c, k, d) => change(t, c, k, "close", d),
  );
  write(
    "post",
    "/table-sessions/:id/move",
    "order.update",
    rev.extend({ targetTableId: id }),
    (t, c, k, d) => change(t, c, k, "move", d),
  );
  write(
    "post",
    "/table-sessions/merge",
    "order.update",
    rev.extend({ sessionId: id, targetTableId: id, targetVersion: version }),
    (t, c, k, d) => change(t, c, d.sessionId, "merge", d),
  );
  r.post("/orders/quote", access("order.create"), async (req, res) =>
    res.ok(await quote(req.ctx.store, items.parse(req.body.items))),
  );
  write("post", "/orders", "order.create", orderInput, createOrder);
  function createOrder(t, c, k, d) {
    return create(t, c, d);
  }
  r.get("/orders", access("order.read"), async (req, res) =>
    res.ok(await list(req.ctx.store, req.query)),
  );
  r.get("/orders/:id", access("order.read"), async (req, res) =>
    res.ok(await details(req.ctx, id.parse(req.params.id))),
  );
  for (const op of ["items", "confirm", "cancel", "complete"])
    write(
      "post",
      "/orders/:id/" + op,
      op === "cancel" ? "order.cancel" : "order.update",
      op === "cancel"
        ? cancel
        : op === "items"
          ? rev.extend({ items, expectedTotal: z.number().int().nonnegative() })
          : op === "confirm"
            ? rev.extend({
                prices: z
                  .array(z.number().int().nonnegative())
                  .max(1000)
                  .optional(),
              })
            : rev,
      (t, c, k, d) => action(t, c, k, op, d),
    );
  write(
    "patch",
    "/orders/:id/items/:itemId",
    "order.update",
    rev.extend({
      qty: z.number().int().min(1).max(100),
      note: z.string().trim().max(500),
    }),
    (t, c, k, d, i) => editPending(t, c, k, i, d),
  );
  write(
    "post",
    "/orders/:id/items/:itemId/cancel",
    "order.cancel",
    cancel,
    (t, c, k, d, i) => transition(t, c, i, "cancel", d, k),
  );
  for (const op of ["start", "ready", "serve"])
    write(
      "post",
      "/order-items/:id/" + op,
      op === "serve" ? "order.update" : "kitchen.update",
      rev,
      (t, c, k, d) => transition(t, c, k, op, d),
    );
  r.get("/kitchen/tickets", access("kitchen.read"), async (req, res) => {
    const rows = await query(
      "SELECT i.id,i.version,i.station,i.status,i.created_at createdAt,i.product_snapshot_json snapshot,o.code,b.code tableCode" +
        joins +
        "JOIN order_items i ON i.order_id=o.id WHERE o.store_id=$store AND i.status IN ('QUEUED','PREPARING','READY') ORDER BY i.created_at,i.id",
      req.ctx,
    );
    res.ok(
      rows.map(({ snapshot, ...row }) => ({
        ...row,
        name: snapshot.name,
        label: snapshot.label,
        options: snapshot.options,
        toppings: snapshot.toppings.map(({ name, qty }) => ({ name, qty })),
        qty: snapshot.qty,
        note: snapshot.note,
      })),
    );
  });
  return r;
}
