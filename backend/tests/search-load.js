import { hybrid, modelVersion, vectors } from "../src/modules/ai/vector.js";
import { inFlight, nearest, merge } from "../src/modules/search/fusion.js";
import { randomUUID } from "node:crypto";
import { connect, createIndex } from "../src/modules/search/index.js";
import { lexical, criteria } from "../src/modules/search/search.js";
import assert from "node:assert/strict";
const es = connect();
const index = "aroma-benchmark-" + randomUUID();
const store = "0";
const names = ["Cà phê sữa đá", "Trà đào", "Matcha", "Bạc xỉu", "Latte"];
try {
  const embeddings = hybrid ? await vectors(names, "passage") : null;
  let degraded = 0;
  await createIndex(es, index);
  for (let i = 0; i < 50000; i += 500) {
    const operations = [];
    for (let j = i; j < i + 500; j++) {
      const name = names[j % names.length];
      operations.push(
        { index: { _index: index, _id: String(j) } },
        {
          ...(hybrid
            ? {
                embedding: embeddings[j % names.length],
                embedding_model_version: modelVersion,
              }
            : {}),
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
        Object.assign(request, { index });
        if (hybrid)
          Object.assign(request, {
            size: 50,
            _source: ["product_id", "category_id"],
          });
        const [result, extra] = await Promise.all([
          inFlight(JSON.stringify(request), () => es.search(request)),
          hybrid ? nearest(es, request, names[i % 5]) : [],
        ]);
        if (hybrid && !extra.length) degraded++;
        const ids = merge(
          result.hits.hits.map((h) => h._source),
          extra,
          0,
          10,
        ).ids;
        assert.equal(ids.length, 10);
        assert(ids.every((id) => Number(id) % 30 <= 20));
        times.push(Math.round(performance.now() - start));
      }),
    );
  }
  console.log(
    { hybrid, degraded },
    "synthetic 50k, concurrency 50, n=250, p95 (ms)",
    {
      cold: times.slice(0, 50).sort((a, b) => a - b)[47],
      warm: times.slice(50).sort((a, b) => a - b)[189],
    },
    times.sort((a, b) => a - b)[237],
  );
} finally {
  await es.indices.delete({ index, ignore_unavailable: true });
  await es.close();
}
