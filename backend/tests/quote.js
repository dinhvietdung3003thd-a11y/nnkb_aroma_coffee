import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { one } from "../src/modules/auth/repository.js";
import { quote, items } from "../src/modules/orders/quote.js";
try {
  const { store, productId, variantId, price } = await one(
    "SELECT store_id store,product_id productId,id variantId,price_vnd price FROM product_variants WHERE status='ACTIVE' ORDER BY id LIMIT 1",
  );
  const [item] = items.parse([{ productId, variantId, qty: 2 }]);
  assert.equal((await quote(store, [item])).total, Number(price) * 2);
  assert.throws(() => items.parse([{ ...item, price: 1 }]));
  for (const change of [
    { variantId: "99999999" },
    { options: { bad: "1" } },
    { toppings: [{ toppingId: "99999999", qty: 1 }] },
    { qty: 100 },
  ])
    await assert.rejects(quote(store, [{ ...item, ...change }]), {
      status: 422,
    });
  console.log("T13 canonical price and invalid selections passed");
} finally {
  await db.close();
}
