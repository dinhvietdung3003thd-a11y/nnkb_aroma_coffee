import assert from "node:assert/strict";
import { db } from "../src/database/index.js";
import { one } from "../src/modules/auth/repository.js";
import { criteria, searchProducts } from "../src/modules/search/search.js";
try {
  const { id } = await one("SELECT id FROM stores WHERE code='AROMA'");
  for (const query of [
    "ca phe sua da",
    "Cà phê sữa đá",
    "caf phe",
    "coffee",
    "SP001",
    "tra dao",
    "matchaa",
  ]) {
    const result = await searchProducts(
      id,
      criteria.parse({ q: query, minPrice: 30000, maxPrice: 50000 }),
      true,
    );
    assert.equal(result.meta.source, "es-lexical");
    assert(result.data.length > 0, query);
    if (query === "SP001") assert.equal(result.data[0].code, "SP001");
    assert(
      result.data.every((p) => p.minPrice >= 30000 && p.maxPrice <= 50000),
    );
    console.log(query, result.data[0].productName, result.meta.tookMs);
  }
  const result = await searchProducts(
    id,
    criteria.parse({ q: "SP001", minPrice: 40000, maxPrice: 40000 }),
    false,
  );
  assert.equal(result.data[0].minPrice, 40000);
  console.log("MySQL variant price passed");
} finally {
  await db.close();
}
