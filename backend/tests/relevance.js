import { db } from "../src/database/index.js";
import { one, query } from "../src/modules/auth/repository.js";
import { criteria, searchProducts } from "../src/modules/search/search.js";
import { fold } from "../src/modules/catalog/validator.js";
import assert from "node:assert/strict";
try {
  const { id } = await one("SELECT id FROM stores WHERE code='AROMA'");
  const rows = await query(
    "SELECT code,name FROM products WHERE store_id=$id AND code REGEXP '^SP0[0-9]{2}$' ORDER BY code LIMIT 30",
    { id },
  );
  assert.equal(rows.length, 30);
  const cases = rows.flatMap(({ code, name }) =>
    [code, name, fold(name)].map((q) => ({ q, code })),
  );
  cases.push(
    { q: "matchaa", code: "SP021" },
    { q: "peach tea", code: "SP011" },
    { q: "ca phe sua da", code: "SP001" },
    { q: "bạc xiu", code: "SP003" },
  );
  for (const semantic of process.env.SEARCH_HYBRID === "true"
    ? [false, true]
    : [false]) {
    const scores = [],
      times = [];
    for (const { code, q } of cases) {
      const result = await searchProducts(
        id,
        criteria.parse({
          q,
          available: "true",
          minPrice: 30000,
          maxPrice: 70000,
        }),
        true,
        semantic,
      );
      assert.equal(
        result.meta.source,
        semantic && !q.startsWith("SP") ? "es-hybrid" : "es-lexical",
      );
      assert(
        result.data.every(
          (x) => x.available && x.minPrice >= 30000 && x.maxPrice <= 70000,
        ),
      );
      const rank = result.data.findIndex((x) => x.code === code) + 1;
      scores.push(rank);
      times.push(result.meta.tookMs);
      if (!rank) console.log("Miss", code, q);
    }
    const mean = (fn) =>
      scores.reduce((sum, n) => sum + fn(n), 0) / scores.length;
    console.log({
      semantic,
      n: scores.length,
      recall: mean((n) => Number(n > 0)),
      mrr: mean((n) => (n ? 1 / n : 0)),
      ndcg: mean((n) => (n ? 1 / Math.log2(n + 1) : 0)),
      p95: times.sort((a, b) => a - b)[Math.ceil(times.length * 0.95) - 1],
    });
  }
} finally {
  await db.close();
}
