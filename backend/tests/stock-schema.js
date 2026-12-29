import { one, query } from "../src/modules/auth/repository.js";
import { db } from "../src/database/index.js";
import { lastId } from "../src/modules/orders/events.js";
import assert from "node:assert/strict";
const t = await db.transaction();
try {
  const bind = await one(
    "SELECT id store FROM stores WHERE code='AROMA'",
    {},
    t,
  );
  const run = (s) => query(s, bind, t);
  const reject = (s) =>
    assert.rejects(run(s), (e) => e.original?.errno === 3819);
  await reject(
    "INSERT INTO stock_items(store_id,base_unit) VALUES($store,'pcs')",
  );
  await run(
    "INSERT INTO ingredients(store_id,code,name,base_unit,allergen_json) VALUES($store,'QA','Test','g',JSON_ARRAY())",
  );
  bind.ingredient = await lastId(t);
  await run(
    "INSERT INTO stock_items(store_id,base_unit,ingredient_id) VALUES($store,'g',$ingredient)",
  );
  bind.item = await lastId(t);
  await reject(
    "INSERT INTO stock_balances(store_id,stock_item_id,on_hand,reserved) VALUES($store,$item,10,12)",
  );
  await reject(
    "INSERT INTO stock_lots(store_id,stock_item_id,lot_code,unit_cost,on_hand) VALUES($store,$item,'QA',1,-1)",
  );
  console.log("Stock schema checks passed");
  console.log(
    await one(
      "SELECT SUM(reserved_quantity) held,COUNT(*) products FROM products WHERE store_id=$store",
      bind,
      t,
    ),
  );
  console.log(
    await query(
      "SELECT status,COUNT(*) n FROM order_items WHERE store_id=$store GROUP BY status",
      bind,
      t,
    ),
  );
} finally {
  await t.rollback();
  await db.close();
}
