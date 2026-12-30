import { inFlight, nearest, merge } from "./fusion.js";
import { hybrid } from "../ai/vector.js";
import { z } from "zod";
import { id } from "../auth/validator.js";
import { query } from "../auth/repository.js";
import { fold } from "../catalog/validator.js";
import { snapshots } from "./snapshot.js";
import { connect, enabled, alias } from "./index.js";
const price = z.coerce.number().int().nonnegative().safe();
export const criteria = z
  .strictObject({
    q: z.string().trim().max(128).default(""),
    category: id.optional(),
    minPrice: price.optional(),
    maxPrice: price.optional(),
    available: z.enum(["true", "false"]).optional(),
    tag: z.string().trim().max(64).optional(),
    page: z.coerce.number().int().min(1).max(100).default(1),
    limit: z.coerce.number().int().min(1).max(50).default(10),
    sort: z
      .enum(["relevance", "priceAsc", "priceDesc", "newest"])
      .default("relevance"),
  })
  .refine((v) => (v.minPrice ?? 0) <= (v.maxPrice ?? Number.MAX_SAFE_INTEGER));
export function lexical(store, f) {
  const filter = [{ term: { store_id: store } }, { term: { active: true } }];
  if (f.category) filter.push({ term: { category_id: f.category } });
  if (f.tag) filter.push({ term: { tags: f.tag } });
  if (f.excludeIngredientIds?.length)
    filter.push(
      { exists: { field: "ingredient_ids" } },
      {
        bool: {
          must_not: [
            { terms: { ingredient_ids: f.excludeIngredientIds } },
            { match_phrase: { name: "ca phe" } },
            { match_phrase: { name: "coffee" } },
          ],
        },
      },
    );
  const variants = [
    {
      range: {
        "variants.price_vnd": {
          gte: f.minPrice ?? 0,
          lte: f.maxPrice ?? Number.MAX_SAFE_INTEGER,
        },
      },
    },
  ];
  if (f.available)
    variants.push({ term: { "variants.available": f.available === "true" } });
  const nested = { path: "variants", filter: { bool: { filter: variants } } };
  filter.push({ nested: { path: "variants", query: nested.filter } });
  const should = f.q
    ? [
        {
          constant_score: {
            filter: { term: { code: f.q.toUpperCase() } },
            boost: 10000,
          },
        },
        {
          multi_match: {
            query: f.q,
            fields: [
              "name^5",
              "category_name^2",
              "description",
              "ingredient_names",
            ],
            fuzziness: "AUTO",
            prefix_length: 1,
            max_expansions: 20,
          },
        },
        {
          multi_match: {
            query: f.q,
            type: "bool_prefix",
            fields: ["suggest", "suggest._2gram", "suggest._3gram"],
          },
        },
        { prefix: { code: { value: f.q.toUpperCase(), boost: 8 } } },
        { term: { tags: { value: f.q, boost: 2 } } },
      ]
    : [];
  const order = f.sort === "priceAsc" ? "asc" : "desc";
  const sort = f.sort.startsWith("price")
    ? [{ "variants.price_vnd": { nested, order } }]
    : f.sort === "newest"
      ? [{ updated_at: "desc" }]
      : ["_score"];
  return {
    index: alias,
    from: (f.page - 1) * f.limit,
    size: f.limit,
    _source: ["product_id"],
    track_total_hits: true,
    query: {
      bool: { filter, should, minimum_should_match: should.length ? 1 : 0 },
    },
    aggs: { categories: { terms: { field: "category_id", size: 100 } } },
    sort: [...sort, { product_id: "asc" }],
  };
}
async function mysql(store, f) {
  const where = [
    "p.store_id=$store",
    "p.status='ACTIVE'",
    "p.deleted_at IS NULL",
    "c.status='ACTIVE'",
    "c.deleted_at IS NULL",
    "(v.status='ACTIVE' OR v.id IS NULL)",
    "COALESCE(v.price_vnd,p.price_vnd) BETWEEN $low AND $high",
  ];
  const bind = {
    store,
    low: f.minPrice ?? 0,
    high: f.maxPrice ?? Number.MAX_SAFE_INTEGER,
    offset: (f.page - 1) * f.limit,
    limit: f.limit,
  };
  if (f.excludeIngredientIds?.length) {
    bind.excluded = JSON.stringify(f.excludeIngredientIds);
    where.push(
      "p.normalized_name NOT LIKE '%ca phe%' AND p.normalized_name NOT LIKE '%coffee%' AND v.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM product_variants x LEFT JOIN recipes r ON r.product_variant_id=x.id AND r.status='ACTIVE' LEFT JOIN recipe_lines l ON l.recipe_id=r.id LEFT JOIN stock_items si ON si.id=l.stock_item_id WHERE x.product_id=p.id AND x.status='ACTIVE' AND (l.id IS NULL OR JSON_CONTAINS($excluded,JSON_QUOTE(CAST(si.ingredient_id AS CHAR)))))",
    );
  }
  if (f.q) {
    bind.term = "%" + fold(f.q).replace(/[!_%]/g, "!$&") + "%";
    bind.code = f.q;
    where.push(
      "(p.normalized_name LIKE $term ESCAPE '!' OR p.code LIKE $term ESCAPE '!' OR p.description LIKE $term ESCAPE '!' OR c.name LIKE $term ESCAPE '!')",
    );
  }
  if (f.tag) {
    bind.tag = f.tag;
    where.push("JSON_CONTAINS(p.tags,JSON_QUOTE($tag))");
  }
  if (f.available)
    where.push(
      f.available === "true"
        ? "COALESCE(v.available_qty,p.quantity)>0"
        : "COALESCE(v.available_qty,p.quantity)<=0",
    );
  if (f.category) {
    where.push("p.category_id=$category");
    bind.category = f.category;
  }
  const from =
    " FROM products p JOIN categories c ON p.category_id=c.id LEFT JOIN product_variants v ON p.id=v.product_id WHERE " +
    where.join(" AND ");
  const order = {
    priceAsc: "MIN(COALESCE(v.price_vnd,p.price_vnd))",
    priceDesc: "MAX(COALESCE(v.price_vnd,p.price_vnd)) DESC",
    newest: "p.created_at DESC",
    relevance: f.q ? "(p.code=$code) DESC" : "p.id DESC",
  }[f.sort];
  const rows = await query(
    "SELECT p.id" +
      from +
      " GROUP BY p.id ORDER BY " +
      order +
      ",p.id LIMIT $limit OFFSET $offset",
    bind,
  );
  const facets = await query(
    "SELECT p.category_id AS categoryId,COUNT(DISTINCT p.id) n" +
      from +
      " GROUP BY p.category_id",
    bind,
  );
  return {
    ids: rows.map((r) => r.id),
    facets: facets.map((r) => ({
      categoryId: r.categoryId,
      count: Number(r.n),
    })),
    total: facets.reduce((a, b) => a + Number(b.n), 0),
  };
}
let client;
export async function searchProducts(
  store,
  f,
  elastic = enabled,
  semantic = false,
) {
  const start = performance.now();
  let result,
    source = "mysql";
  const attempt =
    semantic &&
    hybrid &&
    f.sort === "relevance" &&
    !!f.q &&
    !/^[a-z_-]+[0-9]+$/i.test(f.q);
  if (elastic) {
    try {
      client ??= connect();
      const request = lexical(store, f);
      const { from, size } = request;
      if (attempt)
        Object.assign(request, {
          from: 0,
          size: 50,
          _source: ["product_id", "category_id"],
        });
      const [r, extra] = await Promise.all([
        inFlight(JSON.stringify(request), () =>
          client.search(request, { requestTimeout: 750 }),
        ),
        attempt ? nearest(client, request, f.q) : [],
      ]);
      if (extra.length) {
        result = merge(
          r.hits.hits.map((h) => h._source),
          extra,
          from,
          size,
        );
        source = "es-hybrid";
      } else {
        result = {
          ids: r.hits.hits.map((h) => h._source.product_id),
          facets: r.aggregations.categories.buckets.map((b) => ({
            categoryId: b.key,
            count: b.doc_count,
          })),
          total: r.hits.total.value,
        };
        source = "es-lexical";
        if (attempt && from + size > 50) {
          const fallback = await client.search(lexical(store, f), {
            requestTimeout: 750,
          });
          result.ids = fallback.hits.hits.map((h) => h._source.product_id);
        } else if (attempt) result.ids = result.ids.slice(from, from + size);
      }
    } catch {
      result = null;
    }
  }
  result ??= await mysql(store, f);
  const rows = await snapshots(store, result.ids);
  const data = [];
  for (const key of result.ids) {
    const row = rows.find((r) => r.document.product_id === key);
    if (!row) continue;
    const d = row.document;
    if (
      !d.active ||
      (f.excludeIngredientIds?.length &&
        (!d.ingredient_ids.length ||
          d.ingredient_ids.some((id) => f.excludeIngredientIds.includes(id)) ||
          /ca phe|coffee/.test(fold(d.name)))) ||
      (f.category && d.category_id !== f.category) ||
      (f.tag && !d.tags.includes(f.tag))
    )
      continue;
    const variants = d.variants.filter(
      (v) =>
        v.price_vnd >= (f.minPrice ?? 0) &&
        v.price_vnd <= (f.maxPrice ?? Number.MAX_SAFE_INTEGER) &&
        (!f.available || v.available === (f.available === "true")),
    );
    if (!variants.length) continue;
    data.push({
      productId: key,
      hasImage: Boolean(row.image),
      productName: d.name,
      code: d.code,
      category: d.category_name,
      description: d.description,
      minPrice: Math.min(...variants.map((v) => v.price_vnd)),
      maxPrice: Math.max(...variants.map((v) => v.price_vnd)),
      available: variants.some((v) => v.available),
    });
  }
  return {
    data,
    meta: {
      source,
      degraded:
        (elastic && source === "mysql") || (attempt && source !== "es-hybrid"),
      facets: result.facets,
      total: result.total,
      page: f.page,
      limit: f.limit,
      appliedFilters: f,
      tookMs: Math.round(performance.now() - start),
    },
  };
}
