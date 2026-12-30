import { modelVersion, vectors } from "../ai/vector.js";
export function fuse(...lists) {
  const scores = new Map();
  for (const list of lists)
    list.forEach((id, i) =>
      scores.set(id, (scores.get(id) || 0) + 1 / (61 + i)),
    );
  return [...scores.keys()].sort(
    (a, b) => scores.get(b) - scores.get(a) || a.localeCompare(b),
  );
}
// Share in-flight reads only. Every caller still hydrates from its own DB snapshot.
const pending = new Map();
export function inFlight(key, run) {
  if (!pending.has(key))
    pending.set(
      key,
      Promise.resolve()
        .then(run)
        .finally(() => pending.delete(key)),
    );
  return pending.get(key);
}
export async function nearest(client, lexical, text) {
  try {
    const [query_vector] = await inFlight("vector:" + text, () =>
      vectors([text], "query"),
    );
    const filter = [
      ...lexical.query.bool.filter,
      { term: { embedding_model_version: modelVersion } },
    ];
    const r = await inFlight(
      JSON.stringify([lexical.index, filter, text]),
      () =>
        client.search(
          {
            index: lexical.index,
            _source: ["product_id", "category_id"],
            size: 50,
            knn: {
              field: "embedding",
              query_vector,
              k: 50,
              num_candidates: 150,
              filter,
            },
          },
          { requestTimeout: 500 },
        ),
    );
    return r.hits.hits.map((x) => x._source);
  } catch {
    return [];
  }
}
export function merge(lexical, semantic, from, size) {
  const docs = new Map(
    [...lexical, ...semantic].map((d) => [d.product_id, d.category_id]),
  );
  const counts = new Map();
  for (const category of docs.values())
    counts.set(category, (counts.get(category) || 0) + 1);
  return {
    total: docs.size,
    facets: [...counts].map(([categoryId, count]) => ({ categoryId, count })),
    ids: fuse(
      ...[lexical, semantic].map((list) => list.map((d) => d.product_id)),
    ).slice(from, from + size),
  };
}
