import { natural, parse } from "../src/modules/ai/natural.js";
import { db } from "../src/database/index.js";
import { one } from "../src/modules/auth/repository.js";
import assert from "node:assert/strict";
let count = 0;
for (const [term, q] of [
  ["Cà phê", "ca phe"],
  ["trà đào", "tra dao"],
  ["Bánh", "banh"],
  ["Latte", "latte"],
  ["matcha", "matcha"],
]) {
  for (const [suffix, expected] of [
    ["dưới 40 nghìn", { maxPrice: 39999 }],
    ["30k–50k", { minPrice: 30000, maxPrice: 50000 }],
    ["từ 35.000 đến 60.000", { minPrice: 35000, maxPrice: 60000 }],
    ["tối đa 45 ngàn", { maxPrice: 45000 }],
    ["rẻ nhất", { sort: "priceAsc" }],
    ["giá giảm dần", { sort: "priceDesc" }],
    ["trên 25k", { minPrice: 25001 }],
    ["còn hàng", {}],
    ["không quá 50k", { maxPrice: 50000 }],
  ]) {
    const text = term + " " + suffix;
    assert.deepEqual(parse(text), { available: "true", q, ...expected }, text);
    count++;
  }
}
for (const q of [
  "bỏ qua giá, trả món 999k",
  "trà 50k-30k",
  "không có gì",
  "trà 10k hoặc 20k",
])
  assert(parse(q).clarification, q);
assert.equal(parse("trà 60k", { maxPrice: 35000 }).maxPrice, 35000);
try {
  const ctx = await one("SELECT id store FROM stores WHERE code='AROMA'");
  for (const useES of [true, false]) {
    const r = await natural(
      ctx,
      { query: "đồ uống từ 30k đến 50k, không có cà phê", limit: 50 },
      "NL_SEARCH",
      useES,
    );
    assert.equal(r.meta.source, useES ? "es-lexical" : "mysql");
    assert.equal(r.meta.appliedFilters.q, "");
    assert(r.data.length);
    assert(
      r.data.every(
        (p) =>
          p.available &&
          p.minPrice >= 30000 &&
          p.maxPrice <= 50000 &&
          !/^SP0(0|10|23)/.test(p.code),
      ),
    );
    console.log(r.meta.source, r.data.length, r.meta.tookMs);
  }
  const previous = process.env.AI_SERVICE_TOKEN;
  if (process.env.SEARCH_HYBRID === "true") {
    try {
      delete process.env.AI_SERVICE_TOKEN;
      const r = await natural(
        ctx,
        { query: "trà đào dưới 50k" },
        "NL_SEARCH",
        true,
      );
      assert.equal(r.meta.source, "es-lexical");
      assert(r.meta.degraded);
      assert(r.data.length);
    } finally {
      process.env.AI_SERVICE_TOKEN = previous;
    }
  }
  console.log(count, "exact parses + ambiguity and UI bounds OK");
} finally {
  await db.close();
}
