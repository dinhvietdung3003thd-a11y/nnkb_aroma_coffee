import { Router } from "express";
import { z } from "zod";
import { staffAccess } from "../catalog/routes.js";
import { once } from "../catalog/bulk.js";
import { found } from "../catalog/service.js";
import { id } from "../auth/validator.js";
import { query, one } from "../auth/repository.js";
import { saveMaster, links } from "./master.js";
import { activate, draft, recipes, D } from "./recipe.js";
import { movement, count, approveCount, reconcile } from "./stock.js";
import { getPO, savePO, advance, receipt, confirm } from "./purchase.js";
const decimal = z.string().regex(/^\d{1,12}(\.\d{1,6})?$/);
const positive = decimal.refine((v) => new D(v).gt(0));
const name = z.string().trim().min(1).max(160);
const code = name.max(48);
const reason = z.string().trim().min(3).max(500);
const rev = z.strictObject({ version: z.number().int().positive() });
const base = z.strictObject({
  code,
  name,
  status: z.enum(["ACTIVE", "INACTIVE"]).default("ACTIVE"),
});
const ing = base.extend({
  baseUnit: z.enum(["g", "ml", "pcs"]),
  minStock: decimal.default("0"),
  allergens: z.array(name).max(50).default([]),
});
const supplier = base.extend({
  phone: z.string().trim().max(24).default(""),
  address: z.string().trim().max(255).default(""),
});
const lot = { lotCode: name.max(64), expiresAt: z.iso.datetime().optional() };
const array = (item) => z.array(z.strictObject(item)).min(1).max(200);
const po = z.strictObject({
  supplierId: id,
  dueAt: z.iso.datetime().optional(),
  invoiceRef: name.max(128).optional(),
  lines: array({ stockItemId: id, qty: positive, unitPrice: decimal }),
});
export function inventoryRoutes(cfg) {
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
        d = schema.parse(req.body);
      res.ok(
        await once(
          req.ctx,
          method + " " + path,
          req.get("Idempotency-Key"),
          { key, d },
          (t) => fn(t, req.ctx, key, d),
        ),
      );
    });
  }
  for (const kind of ["suppliers", "ingredients"]) {
    const ingredient = kind === "ingredients",
      permission = ingredient ? "ingredient.manage" : "supplier.manage",
      schema = ingredient ? ing : supplier;
    const sql = ingredient
      ? "SELECT i.id,i.version,i.code,i.name,i.base_unit baseUnit,i.min_stock minStock,i.allergen_json allergens,i.status,s.id stockItemId FROM ingredients i JOIN stock_items s ON s.ingredient_id=i.id WHERE i.store_id=$store"
      : "SELECT i.id,i.version,i.code,i.name,i.phone,i.address,i.status FROM suppliers i WHERE i.store_id=$store";
    read(kind, permission, (c) => query(sql + " ORDER BY i.name", c));
    read(kind + "/:id", permission, async (c, key) => {
      const row = await one(sql + " AND i.id=$key", { ...c, key });
      found(row);
      row.items = await query(
        ingredient
          ? "SELECT from_unit fromUnit,factor,dimension FROM unit_conversions WHERE ingredient_id=$key"
          : "SELECT ingredient_id ingredientId,supplier_sku sku,last_price lastPrice FROM supplier_ingredients WHERE supplier_id=$key",
        { key },
      );
      return row;
    });
    const save = (t, c, k, d) => saveMaster(t, c, kind, k, d);
    write(kind, permission, schema, save);
    write(kind + "/:id", permission, schema.extend(rev.shape), save, "patch");
    write(
      kind + "/:id",
      permission,
      rev,
      (t, c, k, d) => save(t, c, k, { ...d, status: "INACTIVE" }),
      "delete",
    );
    const link = ingredient
      ? z.strictObject({
          fromUnit: z
            .string()
            .trim()
            .toLowerCase()
            .regex(/^[a-z][a-z0-9_-]{0,23}$/),
          factor: positive,
          dimension: z.enum(["MASS", "VOLUME", "COUNT"]),
        })
      : z.strictObject({ ingredientId: id, sku: name.max(80) });
    write(
      kind + "/:id/" + (ingredient ? "conversions" : "ingredients"),
      permission,
      rev.extend({ items: z.array(link).max(200) }),
      (t, c, k, d) => links(t, c, kind, k, d),
      "put",
    );
  }
  for (const kind of ["variants", "toppings"]) {
    const path = kind + "/:id/recipes";
    read(path, "recipe.manage", (c, k) => recipes(undefined, c.store, kind, k));
    write(
      path,
      "recipe.manage",
      z.strictObject({
        lines: array({
          stockItemId: id,
          amount: positive,
          unit: code.optional(),
          waste: decimal.refine((v) => new D(v).lte(1)).default("0"),
        }),
      }),
      (t, c, k, d) => draft(t, c, kind, k, d.lines),
    );
  }
  write("recipes/:id/activate", "recipe.manage", rev, (t, c, k, d) =>
    activate(t, c, k, d.version),
  );
  read("inventory/targets", "recipe.manage", (c) =>
    query(
      "SELECT v.id,v.sku code,CONCAT(p.name,' · ',v.label) name,'variants' kind FROM product_variants v JOIN products p ON p.id=v.product_id WHERE v.store_id=$store AND p.deleted_at IS NULL AND p.tracking_mode='RECIPE' UNION ALL SELECT id,code,name,'toppings' kind FROM toppings WHERE store_id=$store",
      c,
    ),
  );
  read("inventory/balances", "stock.read", (c) =>
    query(
      "SELECT b.stock_item_id id,COALESCE(i.name,v.sku) name,s.base_unit unit,b.on_hand onHand,b.reserved,b.average_cost averageCost,i.min_stock minStock,b.version,COALESCE((SELECT SUM(l.on_hand-l.reserved) FROM stock_lots l WHERE l.stock_item_id=s.id AND (expires_at IS NULL OR expires_at>UTC_TIMESTAMP())),0) available FROM stock_balances b JOIN stock_items s ON s.id=b.stock_item_id LEFT JOIN ingredients i ON i.id=s.ingredient_id LEFT JOIN product_variants v ON v.id=s.product_variant_id WHERE b.store_id=$store ORDER BY name",
      c,
    ),
  );
  read("inventory/reconcile", "stock.read", (c) => reconcile(c.store));
  read("inventory/lots", "stock.read", (c) =>
    query(
      "SELECT id,version,stock_item_id stockItemId,lot_code lotCode,expires_at expiresAt,on_hand onHand,reserved,unit_cost unitCost FROM stock_lots WHERE store_id=$store ORDER BY expires_at IS NULL,expires_at,id",
      c,
    ),
  );
  read("inventory/transactions", "stock.read", (c, k, q) =>
    query(
      "SELECT id,type,stock_item_id stockItemId,lot_id lotId,qty_delta qty,reserve_delta held,unit_cost unitCost,created_at createdAt,reason,reference_type source,reference_id referenceId FROM inventory_transactions WHERE store_id=$store" +
        (q.before ? " AND id<$before" : "") +
        " ORDER BY id DESC LIMIT 100",
      { ...c, before: q.before ? id.parse(q.before) : null },
    ),
  );
  write(
    "inventory/receipts",
    "stock.receive",
    z.strictObject({
      stockItemId: id,
      ...lot,
      qty: positive,
      unit: code.optional(),
      unitCost: decimal,
      reason,
    }),
    (t, c, k, d) => movement(t, c, d, "RECEIVE"),
  );
  write(
    "inventory/issues",
    "stock.issue",
    rev.extend({
      stockItemId: id,
      lotId: id,
      qty: positive,
      waste: z.boolean().default(false),
      reason,
    }),
    (t, c, k, d) => movement(t, c, d, d.waste ? "WASTE" : "ISSUE"),
  );
  write(
    "inventory/adjustments",
    "stock.adjust",
    rev.extend({
      stockItemId: id,
      lotId: id,
      qty: z.string().regex(/^-?\d{1,12}(\.\d{1,6})?$/),
      reason,
    }),
    (t, c, k, d) => movement(t, c, d, "ADJUST"),
  );
  read("stocktakes", "stock.count", (c) =>
    query(
      "SELECT id,code,status,version,reason,created_at createdAt FROM stocktakes WHERE store_id=$store ORDER BY id DESC",
      c,
    ),
  );
  write(
    "stocktakes",
    "stock.count",
    z.strictObject({
      reason,
      lines: array({ lotId: id, qty: decimal, ...rev.shape }),
    }),
    (t, c, k, d) => count(t, c, d),
  );
  write("stocktakes/:id/confirm", "stock.count", rev, approveCount);
  read("purchase-orders", "purchase.manage", (c) =>
    query(
      "SELECT id,code,status,total_vnd total,supplier_id supplierId,version FROM purchase_orders WHERE store_id=$store ORDER BY id DESC",
      c,
    ),
  );
  read("purchase-orders/:id", "purchase.manage", (c, k) =>
    getPO(undefined, c, k),
  );
  write("purchase-orders", "purchase.manage", po, savePO);
  write(
    "purchase-orders/:id",
    "purchase.manage",
    po.extend(rev.shape),
    savePO,
    "patch",
  );
  write("purchase-orders/:id/order", "purchase.manage", rev, (t, c, k, d) =>
    advance(t, c, k, d, "order"),
  );
  write(
    "purchase-orders/:id/cancel",
    "purchase.manage",
    rev.extend({ reason }),
    (t, c, k, d) => advance(t, c, k, d, "cancel"),
  );
  write(
    "purchase-orders/:id/receipts",
    "stock.receive",
    rev.extend({
      lines: array({ itemId: id, qty: positive, unitPrice: decimal, ...lot }),
    }),
    receipt,
  );
  write("purchase-receipts/:id/confirm", "stock.receive", rev, confirm);
  read(
    "inventory/alerts",
    "stock.read",
    async (c) =>
      (
        await one(
          "SELECT value_json alerts FROM system_settings WHERE store_id=$store AND `key`='stock.alerts'",
          c,
        )
      )?.alerts ?? [],
  );
  return r;
}
