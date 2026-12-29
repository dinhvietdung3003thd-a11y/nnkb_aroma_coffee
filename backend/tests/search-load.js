import { randomUUID } from "node:crypto";
import { connect, createIndex } from "../src/modules/search/index.js";
import { lexical, criteria } from "../src/modules/search/search.js";
import assert from "node:assert/strict";
const es = connect();
const index = "aroma-benchmark-" + randomUUID();
const store = "0";
const names = ["Cà phê sữa đá", "Trà đào", "Matcha", "Bạc xỉu", "Latte"];
try {
  await createIndex(es, index);
  for (let i = 0; i < 10000; i += 500) {
    const operations = [];
    for (let j = i; j < i + 500; j++) {
      const name = names[j % names.length];
      operations.push(
        { index: { _index: index, _id: String(j) } },
        {
          store_id: store,
          product_id: String(j),
          active: true,
          name,
          suggest: name,
          category_id: String(j % 5),
          code: "Q" + j,
          variants: [{ price_vnd: 30000 + (j % 30) * 1000, available: true }],
        },
      );
    }
    const result = await es.bulk({ operations }, { requestTimeout: 30000 });
    assert(!result.errors);
  }
  await es.indices.refresh({ index });
  const times = [];
  for (let pass = 0; pass < 5; pass++) {
    await Promise.all(
      Array.from({ length: 50 }, async (_, i) => {
        const request = lexical(
          store,
          criteria.parse({ q: names[i % 5], minPrice: 30000, maxPrice: 50000 }),
        );
        const start = performance.now();
        const result = await es.search({ ...request, index });
        assert.equal(result.hits.hits.length, 10);
        times.push(Math.round(performance.now() - start));
      }),
    );
  }
  console.log(
    "ES-only synthetic 10k, concurrency 50, n=250, p95 (ms)",
    times.sort((a, b) => a - b)[237],
  );
} finally {
  await es.indices.delete({ index, ignore_unavailable: true });
  await es.close();
}
