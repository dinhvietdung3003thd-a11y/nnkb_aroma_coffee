import { draft as draftRecipe } from "../inventory/recipe.js";
import { lastId } from "../orders/events.js";
import { provision } from "../inventory/catalog.js";
import { randomUUID, createHash } from "node:crypto";
import { z } from "zod";
import { query, one, transaction } from "../auth/repository.js";
import { id } from "../auth/validator.js";
import { product } from "./validator.js";
import { conflict, detail, record, save } from "./service.js";
const digest = (s) => createHash("sha256").update(s).digest("hex");
const selection = z.strictObject({
  ids: z
    .array(id)
    .min(1)
    .max(100)
    .refine((ids) => new Set(ids).size === ids.length),
});
export async function once(...args) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await executeOnce(...args);
    } catch (error) {
      if (error.original?.code !== "ER_LOCK_DEADLOCK" || attempt >= 2)
        throw error;
      await new Promise((resolve) =>
        setTimeout(resolve, 25 * 2 ** attempt + Math.random() * 30),
      );
    }
  }
}
async function executeOnce(ctx, operation, key, body, work) {
  const bind = {
    store: ctx.store,
    actor: ctx.jti ? "guest:" + ctx.jti : "user:" + ctx.actor,
    operation,
    key: digest(z.string().trim().min(8).max(128).parse(key)),
    hash: digest(JSON.stringify(body)),
  };
  return transaction(async (t) => {
    const scope =
      "store_id=$store AND actor_scope=$actor AND operation=$operation AND key_hash=$key";
    await query(
      "INSERT INTO idempotency_keys(store_id,actor_scope,operation,key_hash,request_hash,status,expires_at) VALUES($store,$actor,$operation,$key,$hash,'PENDING',UTC_TIMESTAMP()+INTERVAL 24 HOUR) ON DUPLICATE KEY UPDATE id=id",
      bind,
      t,
    );
    const row = await one(
      "SELECT * FROM idempotency_keys WHERE " + scope + " FOR UPDATE",
      bind,
      t,
    );
    conflict(row.request_hash === bind.hash);
    if (row.status === "COMMITTED") return row.response_json;
    const response = await work(t);
    await query(
      "UPDATE idempotency_keys SET status='COMMITTED',response_json=$result WHERE " +
        scope,
      { ...bind, result: JSON.stringify(response) },
      t,
    );
    return response;
  });
}
export async function copy(ctx, t, item, warnings) {
  const data = Object.fromEntries(
    Object.keys(product.shape).map((k) => [k, item[k]]),
  );
  const suffix = " (Bản sao)";
  const draft = await save(ctx, t, "product", null, {
    ...data,
    productName: item.productName.slice(0, 160 - suffix.length) + suffix,
    code: "COPY-" + randomUUID().toUpperCase(),
    quantity: "0",
    status: "DRAFT",
  });
  const bind = {
    store: ctx.store,
    original: item.productId,
    draft: draft.productId,
  };
  await query(
    "UPDATE products c JOIN products p ON p.id=$original SET c.cost_price=p.cost_price WHERE c.id=$draft AND c.store_id=$store",
    bind,
    t,
  );
  // Map source to destination by inserted ID. Labels need not be unique.
  const variants = await query(
    "SELECT id,label,price_vnd price,is_default isDefault FROM product_variants WHERE product_id=$original AND store_id=$store AND status='ACTIVE' ORDER BY id FOR SHARE",
    bind,
    t,
  );
  for (const v of variants) {
    await query(
      "INSERT INTO product_variants(store_id,product_id,sku,label,price_vnd,is_default,status) VALUES($store,$draft,$sku,$label,$price,$isDefault,'ACTIVE')",
      { ...bind, ...v, sku: "V-" + randomUUID() },
      t,
    );
    const variant = await lastId(t);
    if (item.trackingMode !== "RECIPE") continue;
    const lines = await query(
      "SELECT l.stock_item_id stockItemId,l.amount_base amount,l.waste_factor waste,i.status FROM recipes r JOIN recipe_lines l ON l.recipe_id=r.id JOIN stock_items s ON s.id=l.stock_item_id JOIN ingredients i ON i.id=s.ingredient_id WHERE r.store_id=$store AND r.product_variant_id=$id AND r.status='ACTIVE' ORDER BY l.stock_item_id FOR SHARE",
      { store: ctx.store, id: v.id },
      t,
    );
    if (lines.length && lines.every((l) => l.status === "ACTIVE"))
      await draftRecipe(t, ctx, "variants", variant, lines);
    else warnings.push({ id: item.productId, code: "MISSING_RECIPE" });
  }
  await query(
    "INSERT INTO product_option_groups(store_id,product_id,name,required,min_select,max_select,options_json) SELECT store_id,$draft,name,required,min_select,max_select,options_json FROM product_option_groups WHERE product_id=$original AND store_id=$store",
    bind,
    t,
  );
  await query(
    "INSERT INTO product_toppings(store_id,product_id,topping_id,min_qty,max_qty) SELECT pt.store_id,$draft,t.id,pt.min_qty,pt.max_qty FROM product_toppings pt JOIN toppings t ON t.id=pt.topping_id WHERE pt.product_id=$original AND pt.store_id=$store AND t.status='ACTIVE'",
    bind,
    t,
  );
  if (
    await one(
      "SELECT id FROM product_variants WHERE product_id=$original AND status='INACTIVE' UNION ALL SELECT t.id FROM toppings t JOIN product_toppings pt ON pt.topping_id=t.id WHERE pt.product_id=$original AND t.status='INACTIVE' UNION ALL SELECT c.id FROM categories c JOIN products p ON p.category_id=c.id WHERE p.id=$original AND c.status='INACTIVE' LIMIT 1",
      bind,
      t,
    )
  )
    warnings.push({ id: item.productId, code: "INACTIVE_REFERENCE" });
  await provision(t, ctx, draft);
  return draft.productId;
}
export function installBulk(router, access) {
  for (const action of ["bulk-delete", "bulk-duplicate", ":id/duplicate"]) {
    const remove = action === "bulk-delete";
    router.post(
      "/products/" + action,
      access(remove ? "product.delete" : "product.duplicate"),
      async (req, res) => {
        const input = selection.parse(
          req.params.id ? { ids: [req.params.id] } : req.body,
        );
        const result = await once(
          req.ctx,
          "product." + action,
          req.get("Idempotency-Key"),
          input,
          async (t) => {
            const { store } = req.ctx;
            const warnings = [],
              ids = [];
            for (const key of [...input.ids].sort(
              (a, b) => a.length - b.length || a.localeCompare(b),
            )) {
              const item = await detail(store, key, t);
              if (remove) {
                await query(
                  "UPDATE products SET deleted_at=UTC_TIMESTAMP(6),version=version+1 WHERE store_id=$store AND id=$key",
                  { store, key },
                  t,
                );
                await record(req.ctx, t, "product", key, "delete", item, null);
                ids.push(key);
              } else ids.push(await copy(req.ctx, t, item, warnings));
            }
            return { ids, warnings };
          },
        );
        res.ok(result);
      },
    );
  }
}
