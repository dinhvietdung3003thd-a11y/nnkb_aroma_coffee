import { Router } from "express";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { authService } from "./service.js";
import {
  query,
  one,
  transaction,
  byId,
  permissions,
  audit,
} from "./repository.js";
import { register, id, requireValue as check } from "./validator.js";
const unique = z
  .array(id)
  .nonempty()
  .max(80)
  .refine((ids) => new Set(ids).size === ids.length);
const version = z.number().int().positive();
const name = z.string().trim().min(1).max(100);
const deny = (ok) => check(ok, 403, "FORBIDDEN", "Không đủ quyền");
const found = (row) => check(row, 404, "NOT_FOUND", "Không tìm thấy");
const current = (row, v) =>
  check(row.version === v, 409, "STALE", "Dữ liệu đã thay đổi");
async function invalidate(t, user) {
  await query(
    "UPDATE users SET token_version=token_version+1,version=version+1 WHERE id=$user",
    { user },
    t,
  );
  await query(
    "UPDATE refresh_tokens SET revoked_at=UTC_TIMESTAMP() WHERE user_id=$user AND revoked_at IS NULL",
    { user },
    t,
  );
}
async function assign(t, store, user, ids) {
  for (const role of ids)
    found(
      await one(
        "SELECT id FROM roles WHERE id=$role AND store_id=$store",
        { role, store },
        t,
      ),
    );
  await query("DELETE FROM user_roles WHERE user_id=$user", { user }, t);
  for (const role of ids)
    await query(
      "INSERT INTO user_roles(store_id,user_id,role_id) VALUES($store,$user,$role)",
      { store, user, role },
      t,
    );
}
async function mutate(ctx, fn) {
  return transaction(async (t) => {
    const { store, actor } = ctx;
    await one("SELECT id FROM stores WHERE id=$store FOR UPDATE", { store }, t);
    const u = await byId(actor, store, t);
    deny(
      u.status === "ACTIVE" &&
        u.token_version === ctx.tokenVersion &&
        (await permissions(actor, t)).includes("role.manage"),
    );
    const result = await fn(t);
    const owner = await one(
      "SELECT u.id FROM users u JOIN user_roles ur ON u.id=ur.user_id JOIN roles r ON r.id=ur.role_id WHERE u.store_id=$store AND u.status='ACTIVE' AND r.code='OWNER' LIMIT 1",
      { store },
      t,
    );
    check(
      owner,
      409,
      "LAST_OWNER",
      "Cần giữ ít nhất một chủ quán đang hoạt động",
    );
    return result;
  });
}
export function adminRoutes(cfg) {
  const router = Router();
  const auth = authService(cfg);
  router.use(async (req, res, next) => {
    const store = await one(
      "SELECT id FROM stores WHERE code=$code AND status='ACTIVE'",
      { code: cfg.STORE_CODE },
    );
    found(store);
    req.ctx = await auth.authenticate(
      { store: store.id, requestId: res.locals.meta.requestId },
      req.get("authorization")?.match(/^Bearer (.+)$/)?.[1],
    );
    deny(
      req.ctx.user.permissions.includes(
        req.path.startsWith("/audit-logs") ? "audit.read" : "role.manage",
      ),
    );
    res.ok = (data, status = 200, meta = {}) =>
      res.status(status).json({ data, meta: { ...res.locals.meta, ...meta } });
    next();
  });
  for (const [path, fields, table] of [
    [
      "users",
      "id,display_name displayName,email,status,version,(SELECT JSON_ARRAYAGG(CAST(role_id AS CHAR)) FROM user_roles WHERE user_id=users.id) roleIds",
      "users",
    ],
    [
      "roles",
      "id,code,name,version,(SELECT JSON_ARRAYAGG(CAST(permission_id AS CHAR)) FROM role_permissions WHERE role_id=roles.id) permissionIds",
      "roles",
    ],
    ["permissions", "id,code", "permissions"],
    [
      "audit-logs",
      "id,actor_id actorId,action,entity_id entityId,created_at createdAt,request_id requestId",
      "audit_logs",
    ],
  ]) {
    router.get("/" + path, async (req, res) => {
      const { page, limit } = z
        .strictObject({
          page: z.coerce.number().int().min(1).max(100000).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(10),
        })
        .parse(req.query);
      const from =
        " FROM " +
        table +
        (table === "permissions" ? "" : " WHERE store_id=$store");
      const bind = { store: req.ctx.store };
      const { n } = await one("SELECT COUNT(*) n" + from, bind);
      const rows = await query(
        "SELECT " +
          fields +
          from +
          " ORDER BY id DESC LIMIT $limit OFFSET $offset",
        { ...bind, limit, offset: (page - 1) * limit },
      );
      res.ok(rows, 200, {
        page,
        limit,
        total: Number(n),
        totalPages: Math.ceil(Number(n) / limit),
      });
    });
  }
  router.post("/users", async (req, res) => {
    const d = register.extend({ roleIds: unique }).parse(req.body);
    const hash = await bcrypt.hash(d.password, 12);
    const { store } = req.ctx;
    const user = await mutate(req.ctx, async (t) => {
      await query(
        "INSERT INTO users(store_id,email,password_hash,display_name) VALUES($store,$email,$hash,$name)",
        { store, email: d.email, hash, name: d.displayName },
        t,
      );
      const { id: user } = await one(
        "SELECT id FROM users WHERE store_id=$store AND email=$email",
        { store, email: d.email },
        t,
      );
      await assign(t, store, user, d.roleIds);
      await audit(t, req.ctx, "user.create", user, null, {
        roleIds: d.roleIds,
      });
      return user;
    });
    res.ok({ id: user }, 201);
  });
  for (const status of [true, false]) {
    router[status ? "patch" : "put"](
      "/users/:id/" + (status ? "status" : "roles"),
      async (req, res) => {
        const user = id.parse(req.params.id);
        const d = z
          .strictObject(
            status
              ? { version, status: z.enum(["ACTIVE", "DISABLED"]) }
              : { version, roleIds: unique },
          )
          .parse(req.body);
        const { store } = req.ctx;
        await mutate(req.ctx, async (t) => {
          const row = await byId(user, store, t);
          found(row);
          current(row, d.version);
          const before = {
            status: row.status,
            roleIds: (
              await query(
                "SELECT role_id FROM user_roles WHERE user_id=$user",
                { user },
                t,
              )
            ).map((r) => r.role_id),
          };
          if (status)
            await query(
              "UPDATE users SET status=$status WHERE id=$user",
              { status: d.status, user },
              t,
            );
          else await assign(t, store, user, d.roleIds);
          await invalidate(t, user);
          await audit(
            t,
            req.ctx,
            status ? "user.status" : "user.roles",
            user,
            before,
            d,
          );
        });
        res.status(204).end();
      },
    );
  }
  router.post("/roles", async (req, res) => {
    const d = z
      .strictObject({ name, code: z.string().regex(/^[A-Z][A-Z0-9_]{1,47}$/) })
      .parse(req.body);
    const role = await mutate(req.ctx, async (t) => {
      const bind = { ...d, store: req.ctx.store };
      await query(
        "INSERT INTO roles(store_id,code,name) VALUES($store,$code,$name)",
        bind,
        t,
      );
      const row = await one(
        "SELECT id FROM roles WHERE store_id=$store AND code=$code",
        bind,
        t,
      );
      await audit(t, req.ctx, "role.create", row.id);
      return row;
    });
    res.ok(role, 201);
  });
  for (const edit of [true, false]) {
    router[edit ? "patch" : "put"](
      "/roles/:id" + (edit ? "" : "/permissions"),
      async (req, res) => {
        const role = id.parse(req.params.id);
        const d = z
          .strictObject(
            edit ? { version, name } : { version, permissionIds: unique },
          )
          .parse(req.body);
        await mutate(req.ctx, async (t) => {
          const store = req.ctx.store;
          const row = await one(
            "SELECT * FROM roles WHERE store_id=$store AND id=$role FOR UPDATE",
            { store, role },
            t,
          );
          found(row);
          current(row, d.version);
          const before = { version: row.version };
          if (!edit) {
            deny(!["OWNER", "CUSTOMER"].includes(row.code));
            const codes = await query("SELECT id,code FROM permissions", {}, t);
            const selected = codes.filter((r) =>
              d.permissionIds.includes(r.id),
            );
            deny(
              selected.length === d.permissionIds.length &&
                selected.some((r) => r.code === "auth.self") &&
                !selected.some((r) =>
                  ["role.manage", "settings.manage"].includes(r.code),
                ),
            );
            before.permissionIds = (
              await query(
                "SELECT permission_id FROM role_permissions WHERE role_id=$role",
                { role },
                t,
              )
            ).map((r) => r.permission_id);
            await query(
              "DELETE FROM role_permissions WHERE role_id=$role",
              { role },
              t,
            );
            for (const permission of d.permissionIds)
              await query(
                "INSERT INTO role_permissions(store_id,role_id,permission_id) VALUES($store,$role,$permission)",
                { store, role, permission },
                t,
              );
            for (const { user_id } of await query(
              "SELECT user_id FROM user_roles WHERE role_id=$role ORDER BY user_id",
              { role },
              t,
            ))
              await invalidate(t, user_id);
          }
          await query(
            "UPDATE roles SET name=$name,version=version+1 WHERE id=$role",
            { name: d.name ?? row.name, role },
            t,
          );
          await audit(
            t,
            req.ctx,
            edit ? "role.rename" : "role.permissions",
            role,
            before,
            d,
          );
        });
        res.status(204).end();
      },
    );
  }
  return router;
}
