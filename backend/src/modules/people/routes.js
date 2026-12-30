import { Router } from "express";
import { z } from "zod";
import { staffAccess } from "../catalog/routes.js";
import { once } from "../catalog/bulk.js";
import { found, record, conflict } from "../catalog/service.js";
import { query, one, transaction } from "../auth/repository.js";
import { id, requireValue as check } from "../auth/validator.js";
import { revision } from "../payments/bills.js";
import { locked } from "../orders/service.js";
import { lastId } from "../orders/events.js";
import { enroll, member, postPoints } from "./loyalty.js";
import { selection, price, promotion, savePromo } from "./promo.js";
import { cashMovement, close, review } from "./shift.js";
const name = z.string().trim().min(1).max(100),
  code = name.max(48),
  reason = z.string().trim().min(3).max(500);
const amount = z.number().int().positive();
const customer = z.strictObject({
  name,
  phone: z.string().trim().max(24).optional(),
  birthday: z.iso.date().optional(),
  consent: z.boolean().optional(),
});
const tier = z.strictObject({
  code,
  minSpend: z.number().int().nonnegative(),
  vndPerPoint: amount,
});
const staff = z.strictObject({
  userId: id,
  code,
  name,
  position: name,
  status: z.enum(["ACTIVE", "INACTIVE"]),
});
export function normalize(value) {
  if (!value) return null;
  const result = value.replace(/[\s.-]/g, "").replace(/^0/, "+84");
  check(
    /^\+[1-9]\d{7,14}$/.test(result),
    422,
    "PHONE",
    "Số điện thoại không hợp lệ",
  );
  return result;
}
async function profile(t, c, k, d) {
  if (!k) k = await enroll(t, c, d.name);
  const old = await member(t, c.store, k);
  conflict(!d.version || old.version === d.version);
  await query(
    "UPDATE customers SET name=$name,phone_normalized=$phone,birthday=$birthday,consent_at=$consent,version=version+1 WHERE id=$k",
    {
      k,
      name: d.name,
      phone: d.phone === undefined ? old.phone_normalized : normalize(d.phone),
      birthday: d.birthday ?? old.birthday,
      consent:
        d.consent === undefined
          ? old.consent_at
          : d.consent
            ? (old.consent_at ?? new Date())
            : null,
    },
    t,
  );
  await record(c, t, "customer", k, "profile", null, { consent: d.consent });
  return { id: k };
}
async function balance(store, key) {
  const row = await one(
    "SELECT c.id,c.name,c.points,c.spend_vnd spend,l.code tier FROM customers c JOIN loyalty_tiers l ON l.id=c.tier_id WHERE c.id=$key AND c.store_id=$store",
    { store, key },
  );
  found(row);
  row.ledger = await query(
    "SELECT id,type,points_delta delta,created_at createdAt FROM loyalty_transactions WHERE customer_id=$key AND store_id=$store ORDER BY id DESC LIMIT 100",
    { key, store },
  );
  return row;
}
async function saveTier(t, c, k, d) {
  const bind = {
    ...c,
    ...d,
    k,
    benefit: JSON.stringify({ vndPerPoint: d.vndPerPoint }),
  };
  if (k) {
    const row = await one(
      "SELECT * FROM loyalty_tiers WHERE id=$k AND store_id=$store FOR UPDATE",
      bind,
      t,
    );
    found(row);
    conflict(
      row.version === d.version &&
        (Number(row.min_spend_vnd) !== 0 || d.minSpend === 0),
    );
    await query(
      "UPDATE loyalty_tiers SET code=$code,min_spend_vnd=$minSpend,benefit_json=$benefit,version=version+1 WHERE id=$k",
      bind,
      t,
    );
  } else {
    await query(
      "INSERT INTO loyalty_tiers(store_id,code,min_spend_vnd,benefit_json) VALUES($store,$code,$minSpend,$benefit)",
      bind,
      t,
    );
    k = await lastId(t);
  }
  await query(
    "UPDATE customers c SET tier_id=(SELECT id FROM loyalty_tiers l WHERE l.store_id=c.store_id AND l.min_spend_vnd<=c.spend_vnd ORDER BY l.min_spend_vnd DESC LIMIT 1),version=version+1 WHERE c.store_id=$store",
    bind,
    t,
  );
  await record(c, t, "tier", k, "save", null, d);
  return { id: k };
}
async function employee(t, c, k, d) {
  const bind = { ...d, store: c.store, k };
  found(
    await one(
      "SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE u.id=$userId AND u.store_id=$store AND r.code<>'CUSTOMER' LIMIT 1 FOR UPDATE",
      bind,
      t,
    ),
  );
  if (k) {
    const old = await one(
      "SELECT * FROM employees WHERE id=$k AND store_id=$store FOR UPDATE",
      bind,
      t,
    );
    found(old);
    conflict(old.version === d.version && old.user_id === d.userId);
    if (d.status === "INACTIVE")
      conflict(
        !(await one(
          "SELECT id FROM shifts WHERE active_employee=$userId FOR UPDATE",
          bind,
          t,
        )),
      );
    await query(
      "UPDATE employees SET employee_code=$code,name=$name,position=$position,status=$status,version=version+1 WHERE id=$k",
      bind,
      t,
    );
  } else {
    await query(
      "INSERT INTO employees(store_id,user_id,employee_code,name,position,status) VALUES($store,$userId,$code,$name,$position,$status)",
      bind,
      t,
    );
    k = await lastId(t);
  }
  await record(c, t, "employee", k, "save", null, d);
  return { id: k };
}
export function peopleRoutes(cfg) {
  const r = Router(),
    access = staffAccess(cfg);
  function read(path, perm, fn) {
    r.get("/" + path, access(perm), async (req, res) =>
      res.ok(
        await fn(
          req.ctx,
          req.params.id ? id.parse(req.params.id) : null,
          req.query,
        ),
      ),
    );
  }
  function write(path, perm, schema, fn, method = "post") {
    r[method]("/" + path, access(perm), async (req, res) => {
      const key = req.params.id ? id.parse(req.params.id) : null,
        d = schema.parse(req.body),
        retry = req.get("Idempotency-Key");
      res.ok(
        await once(req.ctx, method + " " + path, retry, { key, d }, (t) =>
          fn(t, req.ctx, key, d, retry),
        ),
      );
    });
  }
  const members =
    "SELECT c.id,c.version,c.code,c.name,CONCAT('••••',RIGHT(c.phone_normalized,4)) phone,c.points,c.spend_vnd spend,c.consent_at consent,l.code tier FROM customers c JOIN loyalty_tiers l ON l.id=c.tier_id WHERE c.store_id=$store";
  read("customers", "customer.read", (c, k, q) => {
    const f = z
      .strictObject({
        q: z.string().trim().max(100).default(""),
        before: id.optional(),
      })
      .parse(q);
    const phone = /^(\+|0)[0-9 .-]{8,}$/.test(f.q) ? normalize(f.q) : null;
    return query(
      members +
        " AND (LOCATE($q,c.name)>0 OR LOCATE($q,c.code)>0 OR c.phone_normalized=$phone)" +
        (f.before ? " AND c.id<$before" : "") +
        " ORDER BY c.id DESC LIMIT 100",
      { ...c, ...f, phone },
    );
  });
  read("customers/:id", "customer.read", async (c, key) => {
    const row = await one(members + " AND c.id=$key", { ...c, key });
    found(row);
    return row;
  });
  read("customers/:id/orders", "customer.read", (c, key) =>
    query(
      "SELECT id,code,total_vnd total,status,created_at createdAt FROM orders WHERE store_id=$store AND customer_id=$key ORDER BY id DESC LIMIT 100",
      { ...c, key },
    ),
  );
  read("customers/:id/loyalty", "customer.read", (c, k) => balance(c.store, k));
  read("me/orders", "order.own", (c) =>
    query(
      "SELECT o.code,o.status,o.payment_status paymentStatus,o.total_vnd total,o.created_at createdAt FROM orders o JOIN customers c ON c.id=o.customer_id WHERE o.store_id=$store AND c.user_id=$actor ORDER BY o.id DESC LIMIT 100",
      c,
    ),
  );
  read("me/loyalty", "order.own", async (c) => {
    const row = await one(
      "SELECT id FROM customers WHERE store_id=$store AND user_id=$actor",
      c,
    );
    found(row);
    return balance(c.store, row.id);
  });
  write(
    "customers/:id/loyalty-adjustments",
    "loyalty.manage",
    z.strictObject({
      delta: z
        .number()
        .int()
        .refine((v) => v !== 0),
      reason,
    }),
    async (t, c, k, d, retry) => {
      await postPoints(t, c, k, {
        ...d,
        type: "ADJUST",
        event: "A:" + c.actor + ":" + retry.slice(0, 96),
      });
      await record(c, t, "customer", k, "adjust", null, d);
      return { id: k };
    },
  );
  read("loyalty/tiers", "customer.read", (c) =>
    query(
      "SELECT id,version,code,min_spend_vnd minSpend,benefit_json benefit FROM loyalty_tiers WHERE store_id=$store ORDER BY min_spend_vnd",
      c,
    ),
  );
  read("promotions", "promotion.manage", (c) =>
    query(
      "SELECT id,version,code,type,value,rules_json rules,max_usage maxUsage,starts_at startsAt,ends_at endsAt,status FROM promotions WHERE store_id=$store ORDER BY id DESC",
      c,
    ),
  );
  r.post("/promotions/validate", access("payment.create"), async (req, res) => {
    const d = z
      .strictObject({ ...selection, orderId: id, version: amount })
      .parse(req.body);
    res.ok(
      await transaction(async (t) => {
        const o = await locked(t, req.ctx, d.orderId);
        conflict(o.version === d.version && o.payment_status === "UNPAID");
        return price(t, req.ctx, o, d);
      }),
    );
  });
  read("employees", "employee.manage", (c) =>
    query(
      "SELECT id,version,employee_code code,user_id userId,name,position,status FROM employees WHERE store_id=$store ORDER BY name",
      c,
    ),
  );
  read("employees/accounts", "employee.manage", (c) =>
    query(
      "SELECT DISTINCT u.id,u.display_name name FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE u.store_id=$store AND u.status='ACTIVE' AND r.code<>'CUSTOMER'",
      c,
    ),
  );
  for (const [path, perm, schema, save] of [
    ["customers", "customer.manage", customer, profile],
    ["loyalty/tiers", "loyalty.manage", tier, saveTier],
    ["promotions", "promotion.manage", promotion, savePromo],
    ["employees", "employee.manage", staff, employee],
  ]) {
    write(path, perm, schema, save);
    write(path + "/:id", perm, schema.extend(revision.shape), save, "patch");
  }
  read("work-schedules", "auth.self", (c) =>
    query(
      "SELECT s.id,s.version,e.name,e.user_id userId,s.starts_at startsAt,s.ends_at endsAt,s.clock_in clockIn,s.clock_out clockOut FROM work_schedules s JOIN employees e ON e.id=s.employee_id WHERE s.store_id=$store" +
        (c.user.permissions.includes("employee.manage")
          ? ""
          : " AND e.user_id=$actor") +
        " ORDER BY s.starts_at DESC LIMIT 100",
      c,
    ),
  );
  write(
    "work-schedules",
    "employee.manage",
    z.strictObject({
      employeeId: id,
      startsAt: z.iso.datetime(),
      endsAt: z.iso.datetime(),
    }),
    async (t, c, k, d) => {
      const bind = {
        ...c,
        employeeId: d.employeeId,
        start: new Date(d.startsAt),
        end: new Date(d.endsAt),
      };
      found(
        await one(
          "SELECT id FROM employees WHERE store_id=$store AND id=$employeeId AND status='ACTIVE' FOR UPDATE",
          bind,
          t,
        ),
      );
      conflict(
        bind.start < bind.end &&
          !(await one(
            "SELECT id FROM work_schedules WHERE employee_id=$employeeId AND starts_at<$end AND ends_at>$start FOR UPDATE",
            bind,
            t,
          )),
      );
      await query(
        "INSERT INTO work_schedules(store_id,employee_id,starts_at,ends_at) VALUES($store,$employeeId,$start,$end)",
        bind,
        t,
      );
      return { id: await lastId(t) };
    },
  );
  for (const op of ["in", "out"])
    write(
      "work-schedules/:id/" + op,
      "auth.self",
      revision,
      async (t, c, key, d) => {
        const row = await one(
          "SELECT s.*,s.starts_at<=UTC_TIMESTAMP()+INTERVAL 30 MINUTE AND s.ends_at>UTC_TIMESTAMP() can_start FROM work_schedules s JOIN employees e ON e.id=s.employee_id WHERE e.user_id=$actor AND e.status='ACTIVE' AND s.store_id=$store AND s.id=$key FOR UPDATE",
          { ...c, key },
          t,
        );
        found(row);
        conflict(
          row.version === d.version &&
            (op === "in"
              ? Number(row.can_start) && !row.clock_in
              : row.clock_in && !row.clock_out),
        );
        await query(
          "UPDATE work_schedules SET clock_" +
            op +
            "=UTC_TIMESTAMP(),version=version+1 WHERE id=$key",
          { key },
          t,
        );
        return { id: key };
      },
    );
  read("shifts/history", "shift.open", (c) =>
    query(
      "SELECT s.id,s.version,u.display_name employee,s.employee_id userId,s.starts_at startsAt,s.ends_at endsAt,s.opening_cash openingCash,s.counted_cash countedCash,s.expected_cash expected,s.variance,s.status FROM shifts s JOIN users u ON u.id=s.employee_id WHERE s.store_id=$store" +
        (c.user.permissions.includes("shift.reconcile")
          ? ""
          : " AND s.employee_id=$actor") +
        " ORDER BY s.id DESC LIMIT 100",
      c,
    ),
  );
  write(
    "shifts/:id/cash-movements",
    "shift.open",
    revision.extend({ type: z.enum(["IN", "OUT"]), amount, reason }),
    cashMovement,
  );
  write(
    "shifts/:id/close",
    "shift.close",
    revision.extend({ countedCash: z.number().int().nonnegative(), reason }),
    close,
  );
  write(
    "shifts/:id/review",
    "shift.reconcile",
    revision.extend({ reason }),
    review,
  );
  return r;
}
