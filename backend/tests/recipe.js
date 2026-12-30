import { db } from "../src/database/index.js";
import { one, query } from "../src/modules/auth/repository.js";
import { lastId } from "../src/modules/orders/events.js";
import {
  activate,
  draft,
  availability,
  requirements,
  convert,
} from "../src/modules/inventory/recipe.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
const t = await db.transaction();
try {
  const ctx = {
    ...(await one(
      "SELECT store_id store,id actor FROM users WHERE email='owner@aroma.test'",
      {},
      t,
    )),
    requestId: randomUUID(),
  };
  const run = (sql) => query(sql, ctx, t);
  const variant = (
    await one(
      "SELECT id FROM product_variants WHERE store_id=$store AND sku='SP001-0'",
      ctx,
      t,
    )
  ).id;
  const topping = (
    await one(
      "SELECT id FROM toppings WHERE store_id=$store AND code='TC'",
      ctx,
      t,
    )
  ).id;
  await run(
    "INSERT INTO ingredients(store_id,code,name,base_unit,allergen_json) VALUES($store,'QA','QA','g',JSON_ARRAY())",
  );
  ctx.ingredient = await lastId(t);
  await run(
    "INSERT INTO stock_items(store_id,ingredient_id,base_unit) VALUES($store,$ingredient,'g')",
  );
  ctx.stock = await lastId(t);
  await run(
    "INSERT INTO stock_balances(store_id,stock_item_id,on_hand,average_cost) VALUES($store,$stock,100,2)",
  );
  await run(
    "INSERT INTO stock_lots(store_id,stock_item_id,lot_code,on_hand,unit_cost) VALUES($store,$stock,'QA',100,2)",
  );
  const line = { stockItemId: ctx.stock, amount: "20", waste: "0", unit: "g" };
  assert.equal(
    (await convert(t, ctx.store, { base_unit: "g" }, "1", "kg")).toString(),
    "1000",
  );
  await assert.rejects(convert(t, ctx.store, { base_unit: "g" }, "1", "ml"), {
    status: 422,
  });
  for (const [type, id] of [
    ["variants", variant],
    ["toppings", topping],
  ]) {
    const recipe = await draft(t, ctx, type, id, [line]);
    await activate(t, ctx, recipe.id, 1);
  }
  assert.equal(await availability(t, ctx.store, variant), "5");
  assert.equal(
    await availability(t, ctx.store, variant, [{ toppingId: topping, qty: 1 }]),
    "2",
  );
  const previous = await requirements(t, ctx.store, variant);
  const newer = await draft(t, ctx, "variants", variant, [
    { ...line, amount: "30" },
  ]);
  await activate(t, ctx, newer.id, 1);
  assert.equal(await availability(t, ctx.store, variant), "3");
  assert.equal(previous.lines[0].qty, "20.000000");
  console.log(
    "kg to g, wrong unit, 100/20, topping aggregation, immutable recipe versions passed",
  );
} finally {
  await t.rollback();
  await db.close();
}
