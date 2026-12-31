import { randomUUID } from "node:crypto";
import { query, one } from "../src/modules/auth/repository.js";
import { lastId } from "../src/modules/orders/events.js";
import {
  createStock,
  lockStock,
  reserve,
} from "../src/modules/inventory/ledger.js";
import { receive } from "../src/modules/inventory/stock.js";
import {
  D,
  draft,
  activate,
  refresh,
} from "../src/modules/inventory/recipe.js";
const ingredients = {
  CF: ["Cà phê rang", "g", 1800, 280],
  MILK: ["Sữa tươi", "ml", 18000, 36],
  COND: ["Sữa đặc", "ml", 3000, 65],
  SUGAR: ["Đường", "g", 5000, 26],
  ICE: ["Đá viên", "g", 50000, 2],
  WATER: ["Nước lọc", "ml", 50000, 1],
  CREAM: ["Kem sữa", "ml", 5000, 135],
  SALT: ["Muối", "g", 200, 10],
  COCO: ["Sữa dừa", "ml", 3000, 75],
  TEA: ["Trà đen", "g", 1200, 310],
  OOL: ["Trà ô long", "g", 1000, 325],
  APPLE: ["Táo", "g", 3000, 60],
  LEMONGRASS: ["Sả", "g", 600, 40],
  PEACH: ["Đào", "g", 3000, 120],
  LYCHEE: ["Vải", "g", 3000, 95],
  LEMON: ["Chanh", "g", 3000, 50],
  PASSION: ["Chanh dây", "g", 3000, 70],
  ORANGE: ["Cam", "g", 3000, 45],
  JAS: ["Trà nhài", "g", 1000, 245],
  TARO: ["Bột khoai môn", "g", 2000, 160],
  BROWN: ["Đường đen", "g", 2000, 70],
  MATCHA: ["Matcha", "g", 1000, 550],
  CHOC: ["Chocolate", "g", 2000, 290],
  COOKIE: ["Bánh quy vụn", "g", 2000, 170],
  STRAW: ["Dâu", "g", 3000, 155],
  PEARL: ["Trân châu", "g", 3000, 75],
};
const drinks = [
  { CF: 20, COND: 30, ICE: 120 },
  { CF: 20, ICE: 120 },
  { CF: 15, COND: 30, MILK: 80, ICE: 100 },
  { CF: 20, SALT: 1, CREAM: 40, ICE: 100 },
  { CF: 20, COCO: 90, ICE: 120 },
  { CF: 18, WATER: 150 },
  { CF: 18, MILK: 160 },
  { CF: 18, MILK: 120 },
  { CF: 18, MILK: 120, CHOC: 20 },
  { CF: 18, MILK: 100 },
  { TEA: 8, PEACH: 45, ORANGE: 25, LEMONGRASS: 5, SUGAR: 18, ICE: 100 },
  ...["LYCHEE", "PASSION", "APPLE", "STRAW"].map((f) => ({
    TEA: 8,
    [f]: 45,
    SUGAR: 18,
    ICE: 100,
  })),
  { OOL: 8, MILK: 90, SUGAR: 15, ICE: 100 },
  { JAS: 8, MILK: 90, SUGAR: 15, ICE: 100 },
  { TEA: 8, MILK: 90, SUGAR: 15, ICE: 100 },
  { TARO: 25, MILK: 100, TEA: 8, ICE: 120 },
  { TEA: 8, MILK: 90, BROWN: 25, PEARL: 40, ICE: 100 },
  { MATCHA: 6, MILK: 125, ICE: 150 },
  { CHOC: 30, MILK: 125, ICE: 150 },
  { CF: 20, MILK: 125, ICE: 150 },
  { COCO: 150, COND: 30, ICE: 150 },
  { STRAW: 50, MILK: 125, ICE: 150 },
];
export async function seedInventory(t) {
  const { id: store } = await one(
    "SELECT id FROM stores WHERE code='AROMA' FOR UPDATE",
    {},
    t,
  );
  for (const [code, name] of [
    ["DEMO-BEAN", "Mẫu · Xưởng rang"],
    ["DEMO-DAIRY", "Mẫu · Sữa tươi"],
    ["DEMO-FRUIT", "Mẫu · Trái cây"],
  ])
    await query(
      "INSERT INTO suppliers(store_id,code,name) VALUES($store,$code,$name) ON DUPLICATE KEY UPDATE code=code",
      { store, code, name },
      t,
    );
  const existing = await one(
    "SELECT id FROM system_settings WHERE store_id=$store AND `key`='inventory.enabled'",
    { store },
    t,
  );
  if (
    existing &&
    (await one(
      "SELECT id FROM system_settings WHERE store_id=$store AND `key`='seed.recipe.v3'",
      { store },
      t,
    ))
  )
    return;
  const ctx = { store, actor: null, requestId: randomUUID() };
  async function opening(stock, qty, unitCost) {
    if (new D(qty).isZero()) return;
    const balance = (await lockStock(t, store, [stock])).get(stock);
    await receive(
      t,
      ctx,
      balance,
      { qty, unitCost, lotCode: "OPENING", reason: "Số dư mở kho phát triển" },
      { type: "OPENING", event: "OPEN:" + stock },
    );
  }
  const stock = {};
  for (const [code, [name, unit, qty, cost]] of Object.entries(ingredients)) {
    if (existing) {
      const row = await one(
        "SELECT s.id FROM ingredients i JOIN stock_items s ON s.ingredient_id=i.id WHERE i.store_id=$store AND i.code=$code",
        { store, code },
        t,
      );
      if (row) {
        stock[code] = row.id;
        continue;
      }
      if (!["APPLE", "LEMONGRASS"].includes(code)) return;
    }
    await query(
      "INSERT INTO ingredients(store_id,code,name,base_unit,min_stock,allergen_json) VALUES($store,$code,$name,$unit,$minimum,$allergens)",
      {
        store,
        code,
        name,
        unit,
        minimum: qty / 10,
        allergens: JSON.stringify(
          ["MILK", "CREAM", "COND"].includes(code) ? ["Sữa"] : [],
        ),
      },
      t,
    );
    stock[code] = await createStock(t, store, unit, await lastId(t));
    await opening(stock[code], qty, cost);
  }
  async function formula(type, id, map, scale = 1) {
    const lines = Object.entries(map).map(([code, value]) => ({
      stockItemId: stock[code],
      amount: new D(value).times(scale).toString(),
      waste: "0",
    }));
    const recipe = await draft(t, ctx, type, id, lines);
    await activate(t, ctx, recipe.id, 1);
  }
  await query(
    "INSERT INTO system_settings(store_id,`key`,value_json) VALUES($store,'seed.recipe.v3',JSON_OBJECT('version',2))",
    { store },
    t,
  );
  if (existing) {
    const variants = await query(
      "SELECT v.id,v.label,p.code,p.name,(SELECT GROUP_CONCAT(i.code ORDER BY i.code) FROM recipe_lines l JOIN stock_items s ON s.id=l.stock_item_id JOIN ingredients i ON i.id=s.ingredient_id WHERE l.recipe_id=r.id) ingredients FROM product_variants v JOIN products p ON p.id=v.product_id JOIN recipes r ON r.product_variant_id=v.id AND r.status='ACTIVE' WHERE p.store_id=$store AND p.code IN ('SP011','SP013','SP014','SP015','SP019','SP020','SP023') AND r.revision=1 AND v.label IN ('M','L') AND NOT EXISTS(SELECT 1 FROM recipes other WHERE other.product_variant_id=v.id AND other.revision>1)",
      { store },
      t,
    );
    const previous = {
      SP011: ["Trà đào cam sả", "ICE,PEACH,SUGAR,TEA"],
      SP013: ["Trà chanh dây", "ICE,LEMON,SUGAR,TEA"],
      SP014: ["Trà táo", "ICE,PASSION,SUGAR,TEA"],
      SP015: ["Trà dâu", "ICE,ORANGE,SUGAR,TEA"],
      SP019: ["Trà sữa khoai môn", "BROWN,ICE,MILK,PEARL,TEA"],
      SP020: ["Hồng trà sữa", "ICE,MILK,TARO,TEA"],
      SP023: ["Cà phê đá xay", "COOKIE,ICE,MILK"],
    };
    for (const v of variants) {
      const [name, codes] = previous[v.code];
      if (v.name !== name || v.ingredients !== codes) continue;
      await formula(
        "variants",
        v.id,
        drinks[Number(v.code.slice(2)) - 1],
        v.label === "L" ? "1.25" : "1",
      );
    }
    return;
  }
  for (const row of await query(
    "SELECT id,code FROM toppings WHERE store_id=$store AND code IN ('TC','KS')",
    { store },
    t,
  ))
    await formula(
      "toppings",
      row.id,
      row.code === "TC" ? { PEARL: 40 } : { CREAM: 30 },
    );
  const products = await query(
    "SELECT * FROM products WHERE store_id=$store AND deleted_at IS NULL AND (quantity>0 OR status='ACTIVE' OR EXISTS(SELECT id FROM product_variants WHERE product_id=products.id)) ORDER BY id FOR UPDATE",
    { store },
    t,
  );
  for (const p of products) {
    let variants = await query(
      "SELECT id,label,is_default FROM product_variants WHERE product_id=$id ORDER BY is_default DESC,id",
      p,
      t,
    );
    if (
      p.tracking_mode === "STOCK" &&
      !variants.length &&
      new D(p.quantity).gt(0)
    ) {
      await query(
        "INSERT INTO product_variants(store_id,product_id,sku,label,price_vnd,is_default) VALUES($store,$id,$sku,$unit,$price_vnd,1)",
        { ...p, store, sku: "OPEN-" + p.id },
        t,
      );
      variants = [{ id: await lastId(t) }];
    }
    const recipe =
      /^SP0\d\d$/.test(p.code) && drinks[Number(p.code.slice(2)) - 1];
    for (const [i, v] of variants.entries()) {
      if (p.tracking_mode === "STOCK") {
        const stockId = await createStock(t, store, "pcs", null, v.id);
        if (!i) await opening(stockId, p.quantity, p.cost_price);
      } else if (recipe)
        await formula("variants", v.id, recipe, v.label === "L" ? "1.25" : "1");
    }
    if (!variants.length || (!recipe && p.tracking_mode === "RECIPE"))
      await query(
        "UPDATE products SET status='DRAFT' WHERE id=$id AND status='ACTIVE'",
        p,
        t,
      );
    await refresh(t, store, p.id);
  }
  const held = await query(
    "SELECT id,product_snapshot_json snapshot FROM order_items WHERE store_id=$store AND status='QUEUED' ORDER BY id FOR UPDATE",
    { store },
    t,
  );
  if (held.length) await reserve(t, ctx, held);
  await query(
    "INSERT INTO system_settings(store_id,`key`,value_json) VALUES($store,'inventory.enabled',JSON_OBJECT('migrated',TRUE))",
    { store },
    t,
  );
}
