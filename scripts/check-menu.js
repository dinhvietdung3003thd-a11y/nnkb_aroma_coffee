import assert from "node:assert/strict";
const url = "http://localhost:8080/api/v1/public/";
async function read(path, status = 200) {
  const r = await fetch(url + path);
  assert.equal(r.status, status, path);
  const payload = await r.json();
  assert.doesNotMatch(
    JSON.stringify(payload),
    /"(?:store_id|storeId|version|cost_price|quantity|email|phone|userId|status|image_key|storage_key|sku|available_qty|recipe|source_version)"\s*:/i,
  );
  return payload.data;
}
const categories = await read("categories");
assert(categories.length > 0);
const list = await read("menu?q=SP001");
const row = list.find((x) => x.slug === "sp001");
assert(row);
const p = await read("products/" + row.slug);
assert.equal(row.productId, p.productId);
assert.equal(typeof p.variants[0].available, "boolean");
assert.equal(
  p.available,
  p.variants.some((v) => v.available),
);
assert(p.variants.every((v) => Number.isSafeInteger(v.price)));
await read("products/qa-not-a-menu-code", 404);
await read("menu?status=DRAFT", 422);
console.log(
  "P08 public menu, categories, active product, availability and DTO checks passed",
);
