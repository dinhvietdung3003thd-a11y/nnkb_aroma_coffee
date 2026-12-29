import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { query, one } from "../src/modules/auth/repository.js";
const t = await db.transaction();
try {
  const { id: store } = await one(
    "SELECT id FROM stores WHERE code='AROMA'",
    {},
    t,
  );
  const sql = (q, b = {}) => query(q, { ...b, store }, t);
  await sql(
    "INSERT INTO categories(store_id,code,name,slug) VALUES($store,'QA','Cà phê','qa')",
  );
  const { id: category } = await one(
    "SELECT id FROM categories WHERE store_id=$store AND code='QA'",
    { store },
    t,
  );
  const insert = (price, qty) =>
    sql(
      "INSERT INTO products(store_id,code,name,normalized_name,category_id,unit,price_vnd,quantity,tracking_mode) VALUES($store,'QA','Cà phê','ca phe',$category,'ly',$price,$qty,'STOCK')",
      { price, qty, category },
    );
  const reject = (promise, errno) =>
    assert.rejects(promise, (e) => e.original?.errno === errno);
  await reject(insert(-1, "0"), 3819);
  await reject(insert(1, "-0.01"), 3819);
  await insert(35000, "2.5");
  await reject(insert(35000, "2.5"), 1062);
  const { id: product, quantity } = await one(
    "SELECT id,quantity FROM products WHERE store_id=$store AND code='QA'",
    { store },
    t,
  );
  assert.equal(quantity, "2.500000");
  const variant = (sku, flag) =>
    sql(
      "INSERT INTO product_variants(store_id,product_id,sku,label,price_vnd,is_default) VALUES($store,$product,$sku,$sku,35000,$flag)",
      { product, sku, flag },
    );
  await variant("QA-M", 1);
  await reject(variant("QA-L", 1), 1062);
  await variant("QA-L", 0);
  await variant("QA-S", 0);
  await reject(
    sql("DELETE FROM categories WHERE id=$category", { category }),
    1451,
  );
  console.log(
    "Product money, quantity, code, FK, nullable variant uniqueness passed",
  );
} finally {
  await t.rollback();
  await db.close();
}
