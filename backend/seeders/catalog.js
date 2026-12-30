import { randomUUID } from "node:crypto";
import { one, query } from "../src/modules/auth/repository.js";
import { save } from "../src/modules/catalog/service.js";
const menu = [
  [
    "Cà phê Việt",
    "ca-phe-viet",
    "Cà phê sữa đá|Cà phê đen|Bạc xỉu|Cà phê muối|Cà phê dừa",
  ],
  ["Espresso", "espresso", "Americano|Latte|Cappuccino|Mocha|Flat white"],
  [
    "Trà trái cây",
    "tra-trai-cay",
    "Trà đào cam sả|Trà vải|Trà chanh dây|Trà táo|Trà dâu",
  ],
  [
    "Trà sữa",
    "tra-sua",
    "Trà sữa ô long|Trà sữa nhài|Trà sữa rang|Trà sữa khoai môn|Hồng trà sữa",
  ],
  [
    "Đá xay",
    "da-xay",
    "Matcha đá xay|Sô cô la đá xay|Cà phê đá xay|Dừa đá xay|Dâu đá xay",
  ],
  [
    "Bánh",
    "banh",
    "Bánh chuối|Bánh sừng bò|Bánh phô mai|Bánh hạnh nhân|Bánh quy",
  ],
];
export async function seedCatalog(t) {
  const { id: store } = await one(
    "SELECT id FROM stores WHERE code='AROMA'",
    {},
    t,
  );
  if (
    await one(
      "SELECT id FROM system_settings WHERE store_id=$store AND `key`='seed.catalog.v1'",
      { store },
      t,
    )
  )
    return;
  const ctx = {
    catalogBootstrap: true,
    store,
    requestId: randomUUID(),
    actor: null,
  };
  for (const [i, [name, slug, items]] of menu.entries()) {
    const category = await save(ctx, t, "category", null, {
      name,
      slug,
      code: "DM0" + (i + 1),
      sortOrder: i,
    });
    for (const [j, productName] of items.split("|").entries()) {
      const code = "SP" + String(i * 5 + j + 1).padStart(3, "0");
      const price = (35 + i * 2 + j * 3) * 1000;
      const { productId } = await save(ctx, t, "product", null, {
        code,
        productName,
        price,
        productType: category.id,
        quantity: "25",
        trackingMode: i === 5 ? "STOCK" : "RECIPE",
        unit: i === 5 ? "phần" : "ly",
        status: "ACTIVE",
      });
      for (const [index, label] of (i === 5
        ? ["Phần"]
        : ["M", "L"]
      ).entries()) {
        await query(
          "INSERT INTO product_variants(store_id,product_id,sku,label,price_vnd,is_default) VALUES($store,$productId,$sku,$label,$amount,$flag)",
          {
            store,
            productId,
            sku: code + "-" + index,
            label,
            amount: price + index * 5000,
            flag: index === 0,
          },
          t,
        );
      }
    }
  }
  await query(
    "INSERT INTO toppings(store_id,code,name,price_vnd) VALUES($store,'TC','Trân châu',5000),($store,'KS','Kem sữa',10000)",
    { store },
    t,
  );
  await query(
    "INSERT INTO system_settings(store_id,`key`,value_json) VALUES($store,'seed.catalog.v1',JSON_OBJECT('count',30))",
    { store },
    t,
  );
}
