import { query, one } from "../auth/repository.js";
import { found, conflict, record } from "../catalog/service.js";
import { lastId } from "../orders/events.js";
import { createStock } from "./ledger.js";
import { units, valid } from "./recipe.js";
export async function saveMaster(t, ctx, kind, key, d) {
  const ingredient = kind === "ingredients",
    bind = {
      ...d,
      key,
      store: ctx.store,
      allergens: JSON.stringify(d.allergens ?? []),
    };
  let old = null;
  if (key) {
    old = await one(
      "SELECT * FROM " + kind + " WHERE store_id=$store AND id=$key FOR UPDATE",
      bind,
      t,
    );
    found(old);
    conflict(old.version === d.version);
    if (ingredient && d.status === "INACTIVE")
      conflict(
        !(await one(
          "SELECT l.id FROM recipe_lines l JOIN recipes r ON r.id=l.recipe_id JOIN stock_items s ON s.id=l.stock_item_id WHERE s.ingredient_id=$key AND r.status='ACTIVE' LIMIT 1 FOR UPDATE",
          bind,
          t,
        )),
      );
    if (!ingredient && d.status === "INACTIVE")
      conflict(
        !(await one(
          "SELECT id FROM purchase_orders WHERE supplier_id=$key AND status IN ('DRAFT','ORDERED','PARTIAL') LIMIT 1 FOR UPDATE",
          bind,
          t,
        )),
      );
  }
  if (key && !d.name)
    await query(
      "UPDATE " +
        kind +
        " SET status='INACTIVE',version=version+1 WHERE id=$key",
      bind,
      t,
    );
  else {
    const fields =
      "code=$code,name=$name,status=$status," +
      (ingredient
        ? "min_stock=$minStock,allergen_json=$allergens"
        : "phone=$phone,address=$address");
    if (key) {
      if (ingredient) conflict(old.base_unit === d.baseUnit);
      await query(
        "UPDATE " +
          kind +
          " SET " +
          fields +
          ",version=version+1 WHERE id=$key",
        bind,
        t,
      );
    } else {
      await query(
        "INSERT INTO " +
          kind +
          " SET store_id=$store," +
          fields +
          (ingredient ? ",base_unit=$baseUnit" : ""),
        bind,
        t,
      );
      key = await lastId(t);
      if (ingredient) await createStock(t, ctx.store, d.baseUnit, key);
    }
  }
  await record(ctx, t, kind, key, old ? "update" : "create", old, d);
  return { id: key };
}
export async function links(t, ctx, kind, key, d) {
  const ingredient = kind === "ingredients",
    bind = { store: ctx.store, key };
  const row = await one(
    "SELECT * FROM " + kind + " WHERE store_id=$store AND id=$key FOR UPDATE",
    bind,
    t,
  );
  found(row);
  conflict(row.version === d.version);
  await query(
    ingredient
      ? "DELETE FROM unit_conversions WHERE ingredient_id=$key"
      : "DELETE FROM supplier_ingredients WHERE supplier_id=$key",
    bind,
    t,
  );
  for (const item of d.items) {
    if (ingredient) {
      valid(
        !Object.hasOwn(units, item.fromUnit) &&
          units[row.base_unit][0] === item.dimension,
      );
      await query(
        "INSERT INTO unit_conversions(store_id,ingredient_id,from_unit,to_unit,factor,dimension) VALUES($store,$key,$fromUnit,$unit,$factor,$dimension)",
        { ...bind, ...item, unit: row.base_unit },
        t,
      );
    } else
      await query(
        "INSERT INTO supplier_ingredients(store_id,supplier_id,ingredient_id,supplier_sku) VALUES($store,$key,$ingredientId,$sku)",
        { ...bind, ...item },
        t,
      );
  }
  await query(
    "UPDATE " + kind + " SET version=version+1 WHERE id=$key",
    bind,
    t,
  );
  await record(ctx, t, kind, key, "links", null, d);
  return { id: key, version: d.version + 1 };
}
