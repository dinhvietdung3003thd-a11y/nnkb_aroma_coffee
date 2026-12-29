import { installOptions } from "./options.js";
import { installExport } from "./export.js";
import { installImport } from "./import.js";
import { installFiles } from "./files.js";
import { installBulk } from "./bulk.js";
import { Router } from "express";
import { z } from "zod";
import { authService } from "../auth/service.js";
import { query, one, transaction } from "../auth/repository.js";
import { id, requireValue as check } from "../auth/validator.js";
import { product, category, version, filters } from "./validator.js";
import {
  detail,
  search,
  save,
  categoryFields,
  record,
  found,
  conflict,
} from "./service.js";

export function staffAccess(cfg) {
  const auth = authService(cfg);
  function access(permission) {
    return async (req, res, next) => {
      const store = await one(
        "SELECT id FROM stores WHERE code=$code AND status='ACTIVE'",
        { code: cfg.STORE_CODE },
      );
      found(store);
      req.ctx = await auth.authenticate(
        { store: store.id, requestId: res.locals.meta.requestId },
        req.get("authorization")?.match(/^Bearer (.+)$/)?.[1],
      );
      check(
        req.ctx.user.permissions.includes(permission),
        403,
        "FORBIDDEN",
        "Không đủ quyền",
      );
      res.ok = (data, status = 200, meta = {}) =>
        res
          .status(status)
          .json({ data, meta: { ...res.locals.meta, ...meta } });
      next();
    };
  }
  return access;
}
export function catalogRoutes(cfg) {
  const router = Router();
  const access = staffAccess(cfg);
  router.get(
    "/preferences/product-columns",
    access("product.read"),
    async (req, res) => {
      const row = await one(
        "SELECT value_json FROM user_preferences WHERE user_id=$actor AND `key`='product-columns'",
        { actor: req.ctx.actor },
      );
      res.ok(row?.value_json ?? null);
    },
  );
  router.put(
    "/preferences/product-columns",
    access("product.read"),
    async (req, res) => {
      const columns = z
        .array(
          z.enum([
            "pathImage",
            "productType",
            "price",
            "quantity",
            "unit",
            "status",
            "createDate",
            "updateDate",
            "description",
          ]),
        )
        .max(9)
        .parse(req.body);
      await query(
        "INSERT INTO user_preferences(store_id,user_id,`key`,value_json) VALUES($store,$actor,'product-columns',$value) ON DUPLICATE KEY UPDATE value_json=$value,version=version+1",
        {
          store: req.ctx.store,
          actor: req.ctx.actor,
          value: JSON.stringify(columns),
        },
      );
      res.ok(columns);
    },
  );
  router.get(
    "/products/:id/history",
    access("audit.read"),
    async (req, res) => {
      res.ok(
        await query(
          "SELECT id,action,created_at createdAt,actor_id actorId FROM audit_logs WHERE store_id=$store AND entity_type='product' AND entity_id=$key ORDER BY id DESC LIMIT 100",
          { store: req.ctx.store, key: id.parse(req.params.id) },
        ),
      );
    },
  );
  installBulk(router, access);
  installOptions(router, access);
  installFiles(router, access);
  installImport(router, access);
  installExport(router, access);
  router.get("/products", access("product.read"), async (req, res) => {
    const { data, meta } = await search(
      req.ctx.store,
      filters.parse(req.query),
    );
    res.ok(data, 200, meta);
  });
  router.get("/categories", access("product.read"), async (req, res) => {
    const { page, limit } = z
      .strictObject({
        page: z.coerce.number().int().positive().max(100000).default(1),
        limit: z.coerce.number().int().positive().max(100).default(10),
      })
      .parse(req.query);
    const where =
      " FROM categories WHERE store_id=$store AND deleted_at IS NULL";
    const store = req.ctx.store;
    const total = Number((await one("SELECT COUNT(*) n" + where, { store })).n);
    res.ok(
      await query(
        "SELECT " +
          categoryFields +
          where +
          " ORDER BY sort_order,id LIMIT $limit OFFSET $offset",
        { store, limit, offset: (page - 1) * limit },
      ),
      200,
      { total, page, limit, totalPages: Math.ceil(total / limit) },
    );
  });
  for (const [type, path, schema] of [
    ["product", "/products", product],
    ["category", "/categories", category],
  ]) {
    const perm = (action) =>
      access(type === "product" ? "product." + action : "category.manage");
    router.post(path, perm("create"), async (req, res) => {
      const data = schema.parse(req.body);
      res.ok(await transaction((t) => save(req.ctx, t, type, null, data)), 201);
    });
    router.patch(path + "/:id", perm("update"), async (req, res) => {
      const patch = z
        .strictObject({
          ...Object.fromEntries(
            Object.keys(schema.shape).map((k) => [k, z.unknown().optional()]),
          ),
          version,
        })
        .parse(req.body);
      check(
        Object.keys(patch).length > 1,
        422,
        "EMPTY_PATCH",
        "Thiếu trường cần sửa",
      );
      res.ok(
        await transaction((t) =>
          save(req.ctx, t, type, id.parse(req.params.id), patch),
        ),
      );
    });
    router.delete(path + "/:id", perm("delete"), async (req, res) => {
      const { store } = req.ctx;
      const key = id.parse(req.params.id);
      const expected = version.parse(Number(req.get("If-Match")));
      await transaction(async (t) => {
        const table = type === "product" ? "products" : "categories";
        const before = await one(
          "SELECT * FROM " +
            table +
            " WHERE store_id=$store AND id=$key AND deleted_at IS NULL FOR UPDATE",
          { key, store },
          t,
        );
        found(before);
        conflict(before.version === expected);
        if (type === "category")
          conflict(
            !(await one(
              "SELECT id FROM products WHERE category_id=$key LIMIT 1",
              { key },
              t,
            )),
          );
        await query(
          "UPDATE " +
            table +
            " SET deleted_at=UTC_TIMESTAMP(6),version=version+1 WHERE id=$key AND store_id=$store",
          { key, store },
          t,
        );
        await record(req.ctx, t, type, key, "delete", before, null);
      });
      res.status(204).end();
    });
  }
  router.post(
    "/products/:id/restore",
    access("product.update"),
    async (req, res) => {
      const expected = z.strictObject({ version }).parse(req.body);
      const key = id.parse(req.params.id);
      const { store } = req.ctx;
      res.ok(
        await transaction(async (t) => {
          const item = await detail(store, key, t, true);
          conflict(item.deletedAt && item.version === expected.version);
          const cat = await one(
            "SELECT status FROM categories WHERE id=$id AND store_id=$store AND deleted_at IS NULL FOR SHARE",
            { store, id: item.productType },
            t,
          );
          conflict(
            cat && (cat.status === "ACTIVE" || item.status !== "ACTIVE"),
          );
          await query(
            "UPDATE products SET deleted_at=NULL,version=version+1 WHERE store_id=$store AND id=$key",
            { store, key },
            t,
          );
          const restored = await detail(store, key, t);
          await record(req.ctx, t, "product", key, "restore", item, restored);
          return restored;
        }),
      );
    },
  );
  router.get("/products/:id", access("product.read"), async (req, res) =>
    res.ok(await detail(req.ctx.store, id.parse(req.params.id))),
  );
  return router;
}
