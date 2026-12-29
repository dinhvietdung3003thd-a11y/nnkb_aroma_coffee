import { one, query } from "../auth/repository.js";
import { requireValue as check } from "../auth/validator.js";
import { changed } from "../search/events.js";

// Until recipe/lot accounting is enabled, the catalog is the stock unit.
// The locked line's transition and inventory update share one transaction.
const operations = {
  reserve: "reserved_quantity=reserved_quantity+$qty",
  release: "reserved_quantity=reserved_quantity-$qty",
  consume: "reserved_quantity=reserved_quantity-$qty,quantity=quantity-$qty",
};
export async function inventory(t, store, lines, operation) {
  const amounts = new Map();
  for (const { productId, qty } of lines)
    amounts.set(productId, (amounts.get(productId) ?? 0) + qty);
  for (const id of [...amounts.keys()].sort(
    (a, b) => a.length - b.length || a.localeCompare(b),
  )) {
    const bind = { id, store, qty: amounts.get(id) };
    const row = await one(
      "SELECT quantity-reserved_quantity >= $qty available,reserved_quantity >= $qty held FROM products WHERE store_id=$store AND id=$id FOR UPDATE",
      bind,
      t,
    );
    check(
      Number(operation === "reserve" ? row?.available : row?.held) === 1,
      409,
      "INSUFFICIENT_STOCK",
      "Không đủ tồn khả dụng hoặc không có giữ chỗ",
    );
    await query(
      "UPDATE products SET " +
        operations[operation] +
        ",version=version+1 WHERE store_id=$store AND id=$id",
      bind,
      t,
    );
    await changed(t, store, id);
  }
}
